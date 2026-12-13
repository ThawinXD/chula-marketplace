// The scripts in infra/bin and infra/cron, run for real: in the aws-cli image (bash, curl, GNU date
// and the AWS CLI, as on GitHub's runners), against a Garage standing in for the B2 backup bucket and
// a small HTTP server standing in for the Discord webhook.
import path from 'node:path';
import { startStorage, type TestStorage } from '@chula-marketplace/storage/testing';
import { GenericContainer, Wait, type StartedTestContainer } from 'testcontainers';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { infraDir, ipOf, run } from './helpers.ts';

const AWS_CLI_IMAGE = 'amazon/aws-cli:2.43.6';
const checkout = '/srv/test-checkout/infra';

// Records every request it gets, one JSON line each, and answers 204 like Discord.
const WEBHOOK_SERVER = `
const http = require('node:http'), fs = require('node:fs');
http.createServer((req, res) => {
  let body = '';
  req.on('data', (d) => (body += d)).on('end', () => {
    fs.appendFileSync('/tmp/posts', JSON.stringify({ path: req.url, type: req.headers['content-type'], body }) + '\\n');
    res.writeHead(204).end();
  });
}).listen(8080, () => console.log('listening'));`;

let storage: TestStorage;
let webhook: StartedTestContainer;
let runner: StartedTestContainer;
let webhookUrl: string;

/** Runs bash in infra/ of the runner's checkout, as cron does. */
const sh = (script: string, env: Record<string, string> = {}) =>
  run(runner, ['bash', '-c', `cd ${checkout} && ${script}`], env);

/** The messages the webhook has received so far. */
async function messages(): Promise<{ type: string; content: string }[]> {
  const { stdout } = await webhook.exec(['sh', '-c', 'cat /tmp/posts 2>/dev/null || true']);
  return stdout.split('\n').filter(Boolean).map((line) => {
    const post = JSON.parse(line) as { type: string; body: string };
    return { type: post.type, content: (JSON.parse(post.body) as { content: string }).content };
  });
}

/** What `action` made the webhook receive. */
async function newMessages(action: () => Promise<unknown>): Promise<string[]> {
  const before = (await messages()).length;
  await action();
  return (await messages()).slice(before).map((m) => m.content);
}

beforeAll(async () => {
  [storage, webhook, runner] = await Promise.all([
    startStorage(),
    new GenericContainer('node:24-alpine')
      .withCommand(['node', '-e', WEBHOOK_SERVER])
      .withWaitStrategy(Wait.forLogMessage('listening'))
      .start(),
    new GenericContainer(AWS_CLI_IMAGE)
      .withEntrypoint(['sleep'])
      .withCommand(['infinity'])
      .withCopyDirectoriesToContainer([
        { source: path.join(infraDir, 'bin'), target: `${checkout}/bin` },
        { source: path.join(infraDir, 'cron'), target: `${checkout}/cron` },
      ])
      .start(),
  ]);
  webhookUrl = `http://${ipOf(webhook)}:8080/api/webhooks/1/test`;
  await storage.garage(['bucket', 'create', 'backups']);
  await storage.garage(['bucket', 'allow', '--read', '--write', 'backups', '--key', storage.accessKeyId]);
});

afterAll(async () => {
  await Promise.all([runner?.stop(), webhook?.stop(), storage?.container.stop()]);
});

describe('notify', () => {
  it('posts the message as Discord JSON, with quotes, backslashes and line breaks intact', async () => {
    const message = 'job "backup" failed\\nsecond line with a \\\\ backslash';
    const expected = 'job "backup" failed\nsecond line with a \\ backslash';
    let result!: Awaited<ReturnType<typeof sh>>;
    const sent = await newMessages(async () => {
      result = await sh(`bash bin/notify "$(printf '${message}')"`, { ADMIN_ALERT_WEBHOOK_URL: webhookUrl });
    });
    expect(result.exitCode, result.output).toBe(0);
    expect(sent).toEqual([expected]);
    expect((await messages()).at(-1)?.type).toBe('application/json');
  });

  it('reads the URL from .env.alerts when the environment has none', async () => {
    const sent = await newMessages(() => sh(`printf 'ADMIN_ALERT_WEBHOOK_URL="${webhookUrl}"\\n' > .env.alerts && bash bin/notify hello`));
    expect(sent).toEqual(['hello']);
    await sh('rm .env.alerts');
  });

  it('fails, and says the alert went nowhere, when no URL is set', async () => {
    const result = await sh('bash bin/notify hello');
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('went nowhere: hello');
  });
});

describe('alert-on-fail', () => {
  const env = () => ({ ADMIN_ALERT_WEBHOOK_URL: webhookUrl });

  it('keeps the output of a successful job and alerts nobody', async () => {
    let result!: Awaited<ReturnType<typeof sh>>;
    const sent = await newMessages(async () => {
      result = await sh(`bash bin/alert-on-fail fine bash -c 'echo all good'`, env());
    });
    expect(result.exitCode).toBe(0);
    expect(sent).toEqual([]);
    expect((await sh('cat logs/fine.log')).stdout).toContain('all good');
    expect((await sh('test -e logs/fine.failed.log')).exitCode).not.toBe(0);
  });

  it("alerts with the job's name and exit status, never its output, and keeps the output on the server", async () => {
    let result!: Awaited<ReturnType<typeof sh>>;
    const sent = await newMessages(async () => {
      result = await sh(`bash bin/alert-on-fail broken bash -c 'echo nat.s@student.chula.ac.th; exit 3'`, env());
    });
    expect(result.exitCode).toBe(3);                                   // the job's own status
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain('job "broken" failed (exit 3)');
    expect(sent[0]).toContain('infra/logs/broken.failed.log');
    expect(sent[0]).not.toContain('@student');
    expect((await sh('cat logs/broken.failed.log')).stdout).toContain('nat.s@student.chula.ac.th');
    expect((await sh('stat -c "%a %n" logs logs/broken.log logs/broken.failed.log')).stdout.trim().split('\n'))
      .toEqual(['700 logs', '600 logs/broken.log', '600 logs/broken.failed.log']);
  });

  it("still exits with the job's status when the alert can't be sent", async () => {
    const result = await sh(`bash bin/alert-on-fail broken bash -c 'exit 4'`);
    expect(result.exitCode).toBe(4);
    expect(result.stderr).toContain('went nowhere');
  });

  it('refuses to run without a command', async () => {
    expect((await sh('bash bin/alert-on-fail lonely')).exitCode).toBe(2);
  });
});

describe('install-cron.sh', () => {
  it("fills in this checkout's path and user on the job lines only", async () => {
    const result = await sh('bash bin/install-cron.sh --print');
    expect(result.exitCode, result.output).toBe(0);
    const jobs = result.stdout.split('\n').filter((line) => /^[0-9*]/.test(line));
    expect(jobs).toHaveLength(4);
    expect(jobs[0]).toMatch(new RegExp(`^0 +4 +\\* +\\* +\\* +root +cd ${checkout} && flock -w 600 /tmp/mp-backup.lock bash bin/alert-on-fail backup `));
    expect(jobs[1]).toMatch(new RegExp(`^10,25,40,55 +\\* +\\* +\\* +\\* +root +cd ${checkout} && flock -n /tmp/mp-backup.lock bash bin/alert-on-fail erasure-backup `));
    expect(jobs[2]).toMatch(new RegExp(`^5 +\\* +\\* +\\* +\\* +root +cd ${checkout} && flock -n /tmp/mp-hourly.lock bash bin/alert-on-fail hourly `));
    expect(jobs[3]).toMatch(new RegExp(`^30 +3 +\\* +\\* +\\* +root +cd ${checkout} && flock -n /tmp/mp-nightly.lock bash bin/alert-on-fail nightly `));
    expect(result.stdout).not.toContain('/srv/marketplace/infra');
    expect(result.stdout).toMatch(/^#.*\/srv\/marketplace/m);          // commented lines stay as they are
  });

  it('refuses to install for root', async () => {
    const result = await sh('bash bin/install-cron.sh');
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('not as root');
  });
});

describe('backup-freshness.sh', () => {
  const env = (extra: Record<string, string> = {}) => ({
    BACKUP_S3_ENDPOINT: `http://${ipOf(storage.container)}:3900`,
    BACKUP_BUCKET: 'backups',
    AWS_ACCESS_KEY_ID: storage.accessKeyId,
    AWS_SECRET_ACCESS_KEY: storage.secretAccessKey,
    AWS_DEFAULT_REGION: 'garage',
    ADMIN_ALERT_WEBHOOK_URL: webhookUrl,
    ...extra,
  });
  const check = (extra: Record<string, string> = {}) => sh('bash bin/backup-freshness.sh', env(extra));

  it('alerts when the bucket holds no snapshots', async () => {
    let result!: Awaited<ReturnType<typeof sh>>;
    const sent = await newMessages(async () => { result = await check(); });
    expect(result.exitCode).toBe(1);
    expect(sent).toEqual(['marketplace backups: the backup bucket holds no snapshots at all.']);
  });

  it('passes, and logs nothing about the bucket, when the newest snapshot is recent', async () => {
    const put = await sh(
      `echo encrypted > /tmp/snapshot && aws s3api put-object --endpoint-url "$BACKUP_S3_ENDPOINT" --bucket backups --key snapshots/0123abcd --body /tmp/snapshot`,
      env({ AWS_REQUEST_CHECKSUM_CALCULATION: 'when_required' }),
    );
    expect(put.exitCode, put.output).toBe(0);
    let result!: Awaited<ReturnType<typeof sh>>;
    const sent = await newMessages(async () => { result = await check(); });
    expect(result.exitCode, result.output).toBe(0);
    expect(result.output.trim()).toBe('Backups are fresh.');
    expect(sent).toEqual([]);
  });

  it('alerts when the newest snapshot is older than the limit', async () => {
    let result!: Awaited<ReturnType<typeof sh>>;
    const sent = await newMessages(async () => { result = await check({ MAX_AGE_HOURS: '0' }); });
    expect(result.exitCode).toBe(1);
    expect(sent).toEqual(['marketplace backups: the newest snapshot is 0 hours old (the limit is 0).']);
  });

  it("alerts when the bucket can't be listed, without the key in the message", async () => {
    let result!: Awaited<ReturnType<typeof sh>>;
    const sent = await newMessages(async () => { result = await check({ AWS_SECRET_ACCESS_KEY: 'wrong-secret' }); });
    expect(result.exitCode).toBe(1);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatch(/^marketplace backups: the backup bucket can't be listed \(.+\)\.$/);
    expect(sent[0]).not.toContain('wrong-secret');
    expect(sent[0]).not.toContain(storage.accessKeyId);
  });
});
