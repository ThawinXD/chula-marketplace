import type { Tx } from '@chula-marketplace/db';
import { describe, expect, it, vi } from 'vitest';
import { UsersRepository } from './users.repository.ts';

describe('UsersRepository.scrubForErasure', () => {
  it('clears all PII columns and banned_reason when transitioning a user to DELETED', async () => {
    const repo = new UsersRepository();
    let capturedPatch: Record<string, unknown> | undefined;
    let capturedWhere: unknown[] | undefined;

    const queryBuilder = {
      set: vi.fn((patch: Record<string, unknown>) => {
        capturedPatch = patch;
        return queryBuilder;
      }),
      where: vi.fn((...args: unknown[]) => {
        capturedWhere = args;
        return queryBuilder;
      }),
      execute: vi.fn(async () => undefined),
    };

    const tx = {
      updateTable: vi.fn((table: string) => {
        expect(table).toBe('users');
        return queryBuilder;
      }),
    } as unknown as Tx;

    await repo.scrubForErasure(tx, 'user-123');

    expect(capturedWhere).toEqual(['id', '=', 'user-123']);
    expect(capturedPatch).toMatchObject({
      google_id: null,
      email: null,
      display_name: null,
      public_name: null,
      custom_name: null,
      default_dorm_building_id: null,
      default_contact_links: null,
      avatar_url: null,
      banned_reason: null,
      status: 'DELETED',
    });
    expect(capturedPatch?.['deleted_at']).toBeDefined();
    expect(capturedPatch?.['updated_at']).toBeDefined();
  });
});
