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
});
