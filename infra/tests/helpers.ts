import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { GenericContainer, type StartedTestContainer } from 'testcontainers';

/** infra/ (the compose project directory). */
export const infraDir = path.resolve(import.meta.dirname, '..');

/**
 * Builds the backup image from infra/backup with the docker CLI, as `docker compose build backup`
 * and CI do. (Testcontainers' own BuildKit builds stall on Docker Desktop.) Docker's layer cache
 * makes every build after the first one quick.
 */
export function buildBackupImage(): GenericContainer {
  const tag = 'marketplace-backup:test';
  execFileSync('docker', ['build', '--quiet', '--tag', tag, path.join(infraDir, 'backup')], { stdio: ['ignore', 'ignore', 'inherit'] });
  return new GenericContainer(tag);
}

/** The container's address on its Docker network, for reaching it from another container. */
export function ipOf(container: StartedTestContainer): string {
  return container.getIpAddress(container.getNetworkNames()[0]!);
}

/** Runs a command in a container and returns its result; never throws on a non-zero exit. */
export async function run(container: StartedTestContainer, command: string[], env: Record<string, string> = {}) {
  return container.exec(command, { env });
}
