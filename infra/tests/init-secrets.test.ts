// init-secrets.sh on Linux (inside the backup image, which has bash): it creates every secret file
// with chmod 600, keeps .env.backup consistent with Postgres, and never overwrites anything.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { StartedTestContainer } from 'testcontainers';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildBackupImage, infraDir, run } from './helpers.ts';

let box: StartedTestContainer;
const dir = '/srv/marketplace/infra';
const sh = (script: string) => run(box, ['bash', '-c', `cd ${dir} && ${script}`]);
const files = [
  '.env.postgres', '.env.meili', '.env.backup', '.env.owner', '.env.api', '.env.alerts', '.env.cloudflared',
  'secrets/garage_rpc_secret', 'secrets/restic_password',
];

beforeAll(async () => {
  const image = buildBackupImage();
  box = await image
    .withCommand(['sleep', 'infinity'])
    .withCopyContentToContainer([{
      content: readFileSync(path.join(infraDir, 'init-secrets.sh'), 'utf8'),
      target: `${dir}/init-secrets.sh`,
    }])
    .start();
});

afterAll(async () => {
  await box?.stop();
});

describe('init-secrets.sh', () => {
  it('creates every secret file, readable only by its owner', async () => {
    const result = await sh('bash init-secrets.sh');
    expect(result.exitCode, result.output).toBe(0);
    expect(result.stdout).toContain('break-glass record');
    expect(result.stdout).toContain('Fill in RESTIC_REPOSITORY');
    expect(result.stdout).toContain('Discord webhook URL in .env.alerts');
    expect(result.stdout).toContain('COMPOSE_PROFILES=tunnel');

    const modes = await sh(`stat -c '%a %n' secrets ${files.join(' ')}`);
    expect(modes.stdout.trim().split('\n')).toEqual(['700 secrets', ...files.map((f) => `600 ${f}`)]);
  });

  it('writes random values of the right shape, and the same Postgres password in both files', async () => {
    const env = (await sh('cat .env.postgres .env.meili .env.backup .env.owner secrets/garage_rpc_secret')).stdout;
    const pgPassword = /^POSTGRES_PASSWORD=([0-9a-f]{48})$/m.exec(env)?.[1];
    expect(pgPassword).toBeDefined();
    expect(env).toContain(`PG_OWNER_URL=postgres://app_owner:${pgPassword}@postgres:5432/marketplace?sslmode=disable`);
    expect(env).toContain(`DATABASE_URL_OWNER=postgres://app_owner:${pgPassword}@postgres:5432/marketplace?sslmode=disable`);
    expect(env).toMatch(/^MEILI_MASTER_KEY=[0-9a-f]{64}$/m);

    // The API's settings: what only this server needs is generated, the rest left to fill in.
    const api = (await sh('cat .env.api')).stdout;
    expect(api).toMatch(/^DATABASE_URL=postgres:\/\/app_api:[0-9a-f]{48}@postgres:5432\/marketplace\?sslmode=disable$/m);
    expect(api).toMatch(/^INTERNAL_API_TOKENS=[0-9a-f]{64}$/m);
    expect(api).toMatch(/^S3_ACCESS_KEY_ID=GK[0-9a-f]{24}$/m);
    expect(api).toMatch(/^S3_SECRET_ACCESS_KEY=[0-9a-f]{64}$/m);
    expect(api).toMatch(/^IMG_PUBLIC_BASE=https:\/\/img\.CHANGE_ME$/m);
    expect(api).toMatch(/^MEILI_SEARCH_KEY=$/m);
    // Email stays on the console provider until Resend is set up: left empty, not CHANGE_ME,
    // because deploy.sh refuses to start while any CHANGE_ME is left.
    expect(api).toMatch(/^EMAIL_PROVIDER=console$/m);
    expect(api).toMatch(/^EMAIL_API_KEY=$/m);
    expect(api).toMatch(/^EMAIL_FROM=$/m);
    // Generated now, so it is already there when Resend is turned on (the API requires it then).
    expect(api).toMatch(/^EMAIL_UNSUBSCRIBE_SECRET=[0-9a-f]{64}$/m);
    expect(api).not.toMatch(/^ADMIN_ALERT_WEBHOOK_URL=/m);
    expect((await sh('cat .env.alerts')).stdout).toMatch(/^ADMIN_ALERT_WEBHOOK_URL=$/m);
    expect(env).toMatch(/^[0-9a-f]{64}$/m);                       // Garage's RPC secret: 32 bytes as hex
  });

  it('never overwrites a file that exists, and rebuilds a missing .env.backup from the existing password', async () => {
    const before = (await sh(`sha256sum ${files.join(' ')}`)).stdout;
    const again = await sh('bash init-secrets.sh');
    expect(again.exitCode).toBe(0);
    expect(again.stdout).not.toContain('break-glass record');
    expect((await sh(`sha256sum ${files.join(' ')}`)).stdout).toBe(before);

    const pgUrl = (await sh('grep ^PG_OWNER_URL .env.backup')).stdout;
    expect((await sh('rm .env.backup && bash init-secrets.sh')).exitCode).toBe(0);
    expect((await sh('grep ^PG_OWNER_URL .env.backup')).stdout).toBe(pgUrl);
  });
});
