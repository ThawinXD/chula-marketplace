// Sets up the Garage container of the docker-compose.yml in the current directory: layout, the
// API key, both buckets and the public website alias. Safe to run again.
//   node --env-file=.env packages/storage/scripts/setup.ts      (from the repository root)
// Reads S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, IMG_PUBLIC_BASE and, optionally, GARAGE_CAPACITY.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { setupGarage, type GarageCli } from '../src/setup.ts';

const run = promisify(execFile);

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set. Copy .env.example to .env (pnpm dev:env) and run from the repository root.`);
  return value;
}

const garage: GarageCli = async (args) => {
  const { stdout } = await run('docker', ['compose', 'exec', '-T', '-e', 'RUST_LOG=warn', 'garage', '/garage', ...args]);
  return stdout;
};

await setupGarage(garage, {
  accessKeyId: env('S3_ACCESS_KEY_ID'),
  secretAccessKey: env('S3_SECRET_ACCESS_KEY'),
  imgHost: new URL(env('IMG_PUBLIC_BASE')).hostname,
  capacity: process.env.GARAGE_CAPACITY ?? '10G',
});
console.log('Garage is ready: buckets "uploads" and "images", key marketplace-api, images served for', new URL(env('IMG_PUBLIC_BASE')).hostname);
