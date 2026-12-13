// Runs tests/compose-check.sh against the real infra/docker-compose.yml (see that script for what it
// checks). It runs from a docker:cli container so that it works the same on Linux, and on Windows
// and macOS, where Docker runs in a VM and the repository's own files look world-readable to it.
import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';
import { infraDir } from './helpers.ts';

const run = promisify(execFile);
const workDir = '/tmp/mkt-infratest';            // on the Docker host; the script empties it when done

it('starts the stack, keeps it private, and backs up and restores through S3', async () => {
  const result = await run('docker', [
    'run', '--rm',
    '-v', '/var/run/docker.sock:/var/run/docker.sock',
    '-v', `${workDir}:${workDir}`,
    '-v', `${path.dirname(infraDir)}:/src:ro`,
    'docker:29-cli',
    'sh', '-c', 'apk add --no-cache -q bash coreutils util-linux git && bash /src/infra/tests/compose-check.sh',
  ], { maxBuffer: 16 * 1024 * 1024 }).catch((e: { stdout?: string; stderr?: string; message: string }) => {
    throw new Error(`compose-check.sh failed:\n${e.stdout ?? ''}\n${e.stderr ?? e.message}`);
  });
  expect(result.stdout).toContain('ALL CHECKS PASSED');
}, 600_000);
