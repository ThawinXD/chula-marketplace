import type { Db } from '@chula-marketplace/db';
import { describe, expect, it } from 'vitest';
import { HealthRepository } from './health.repository.ts';

describe('HealthRepository.ping', () => {
  it('returns false within timeoutMs when a pooled query hangs', async () => {
    const repo = new HealthRepository();
    const hangingDb = {
      executeQuery: () => new Promise(() => undefined),
      getExecutor: () => hangingDb,
    } as unknown as Db;

    await expect(repo.ping(hangingDb, 20)).resolves.toBe(false);
  });
});
