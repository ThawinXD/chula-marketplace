// Creates .env from .env.example with fresh random local-only secrets. Never overwrites an existing .env.
//   node scripts/init-env.ts      (pnpm dev:env)
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const target = path.join(root, '.env');
if (existsSync(target)) {
  console.log('.env already exists; leaving it alone. Delete it first to make a new one.');
  process.exit(0);
}

const hex = (bytes: number) => randomBytes(bytes).toString('hex');
const values: Record<string, string> = {
  POSTGRES_PASSWORD: hex(16),
  INTERNAL_API_TOKEN: hex(32),
  GARAGE_RPC_SECRET: hex(32),
  S3_ACCESS_KEY_ID: `GK${hex(12)}`,
  S3_SECRET_ACCESS_KEY: hex(32),
  MEILI_MASTER_KEY: hex(32),
};

const template = readFileSync(path.join(root, '.env.example'), 'utf8');
const env = template.replace(/\{\{(\w+)\}\}/g, (_, name: string) => {
  const value = values[name];
  if (value === undefined) throw new Error(`.env.example uses {{${name}}}, which init-env doesn't know`);
  return value;
});
writeFileSync(target, env, { mode: 0o600 });
console.log('Created .env with new local-only secrets.');
