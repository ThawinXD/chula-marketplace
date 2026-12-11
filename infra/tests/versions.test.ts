// Production runs the same versions the tests run against. These are plain text checks, so a tag
// changed in one place and not the others fails CI instead of surfacing on the server.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { infraDir } from './helpers.ts';

const repo = path.dirname(infraDir);
const read = (file: string) => readFileSync(path.join(repo, file), 'utf8');

/** Every `image:` in a compose file, by service name. */
function composeImages(file: string): Record<string, string> {
  const images: Record<string, string> = {};
  let service = '';
  for (const line of read(file).split('\n')) {
    const name = /^ {2}([a-z][\w-]*):\s*$/.exec(line);
    if (name) service = name[1]!;
    const image = /^ {4}image:\s*(\S+)/.exec(line);
    if (image && service) images[service] = image[1]!;
  }
  return images;
}

/** The value of `export const NAME = '...'` in a source file. */
function constant(file: string, name: string): string {
  const match = new RegExp(`export const ${name} = '([^']+)'`).exec(read(file));
  if (!match) throw new Error(`${name} not found in ${file}`);
  return match[1]!;
}

const production = composeImages('infra/docker-compose.yml');
const development = composeImages('docker-compose.yml');

describe('image versions', () => {
  it('Garage and Meilisearch match the tests, in production and development', () => {
    const garage = constant('packages/storage/src/testing.ts', 'GARAGE_IMAGE');
    const meilisearch = constant('packages/search/src/testing.ts', 'MEILISEARCH_IMAGE');
    expect([production.garage, development.garage]).toEqual([garage, garage]);
    expect([production.meilisearch, development.meilisearch]).toEqual([meilisearch, meilisearch]);
  });

  it('Postgres matches the tests, in production and development', () => {
    const tested = /new PostgreSqlContainer\('([^']+)'\)/.exec(read('packages/db/tests/helpers/db.ts'))?.[1];
    expect([production.postgres, development.postgres]).toEqual([tested, tested]);
  });

  it("the migrate service's dbmate is the version in pnpm-lock.yaml, which the tests run", () => {
    const locked = /^ {2}dbmate@([\d.]+):/m.exec(read('pnpm-lock.yaml'))?.[1];
    expect(locked).toBeDefined();
    expect(production.migrate).toBe(`ghcr.io/amacneil/dbmate:${locked}`);
  });

  it('the API Dockerfile matches .nvmrc (Node major) and package.json (pnpm version)', () => {
    const dockerfile = read('apps/api/Dockerfile');
    const nodeMajor = read('.nvmrc').trim();
    const pkg = JSON.parse(read('package.json')) as { packageManager: string };
    const fromTags = [...dockerfile.matchAll(/^FROM node:(\d+)-slim\b/gm)].map((m) => m[1]);
    expect(fromTags.length).toBeGreaterThanOrEqual(2);
    for (const tag of fromTags) {
      expect(tag).toBe(nodeMajor);
    }
    expect(dockerfile).toContain(`npm install -g ${pkg.packageManager}`);
  });

  it('CI builds and pushes the same api and backup image repositories that compose pulls', () => {
    const ci = read('.github/workflows/ci.yml');
    const apiRepo = production.api?.split(':')[0];
    const backupRepo = production.backup?.split(':')[0];
    expect(apiRepo).toBe('ghcr.io/thawinxd/marketplace-api');
    expect(backupRepo).toBe('ghcr.io/thawinxd/marketplace-backup');
    expect(ci).toContain(`image: ${apiRepo}`);
    expect(ci).toContain(`image: ${backupRepo}`);
  });
});

describe("bin/setup-stores.sh does what the packages' setup code does", () => {
  const script = read('infra/bin/setup-stores.sh');
  const storage = read('packages/storage/src/setup.ts');
  const search = read('packages/search/src/setup.ts');
  const tsString = (source: string, pattern: RegExp) => pattern.exec(source)?.[1];

  it('the same buckets, key name and index', () => {
    const buckets = /for bucket in ([\w ]+); do/.exec(script)?.[1]?.split(' ');
    expect(buckets).toEqual([tsString(storage, /uploads: '(\w+)'/), tsString(storage, /images: '(\w+)'/)]);
    expect(/key import --yes -n (\S+) /.exec(script)?.[1]).toBe(tsString(storage, /API_KEY_NAME = '([^']+)'/));
    expect(/\{"uid":"(\w+)","primaryKey":"id"\}/.exec(script)?.[1]).toBe(tsString(search, /INDEX_UID = '([^']+)'/));
  });

  it('the same Meilisearch keys: UIDs, names and actions', () => {
    const fromTs = [...search.matchAll(/(\w+): \{\s*(?:\/\*\*.*?\*\/\s*)?uid: '([^']+)',\s*name: '([^']+)',\s*actions: \[([^\]]*)\]/gs)]
      .map((m) => ({ uid: m[2], name: m[3], actions: [...m[4]!.matchAll(/'([^']+)'/g)].map((a) => a[1]).sort() }));
    const fromScript = [...script.matchAll(/^define_key \w+ (\S+) (\S+) '(\[[^']*\])'$/gm)]
      .map((m) => ({ uid: m[1], name: m[2], actions: (JSON.parse(m[3]!) as string[]).sort() }));
    expect(fromTs).toHaveLength(2);
    expect(fromScript).toEqual(fromTs);
  });
});
