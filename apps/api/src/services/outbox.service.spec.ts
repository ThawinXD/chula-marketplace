import type { Db } from '@chula-marketplace/db';
import { describe, expect, it } from 'vitest';
import type { Config } from '../common/config.ts';
import { createPinoLogger } from '../common/logger.ts';
import type { EmailSender } from '../data/adapters/email.adapter.ts';
import type { WebhookAlertAdapter } from '../data/adapters/webhook.adapter.ts';
import type { ItemsRepository } from '../data/repositories/items.repository.ts';
import type { ClaimedOutboxRow, OutboxRepository } from '../data/repositories/outbox.repository.ts';
import { OutboxService } from './outbox.service.ts';
import type { SearchService } from './search.service.ts';

describe('OutboxService', () => {
  it('claims inside a short transaction, dispatches outside tx, and persists outcomes per row', async () => {
    const claimTx = { kind: 'tx' };
    let inTx = false;
    const dispatchedOutsideTx: boolean[] = [];
    const doneIds: string[] = [];
    const failedIds: Array<{ id: string; message: string }> = [];

    const claimedRows: ClaimedOutboxRow[] = [
      { id: '1', topic: 'SEARCH_SYNC', payload: { itemId: 'item-ok' }, attempts: 0 },
      { id: '2', topic: 'SEARCH_SYNC', payload: { itemId: 'item-fail' }, attempts: 0 },
      { id: '3', topic: 'ADMIN_ALERT', payload: { kind: 'TEST', message: 'ok' }, attempts: 0 },
    ];

    const db = {
      transaction: () => ({
        execute: async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
          inTx = true;
          try {
            return await fn(claimTx);
          } finally {
            inTx = false;
          }
        },
      }),
    } as unknown as Db;

    const outboxRepo = {
      claimDueBatch: async (tx: unknown) => {
        expect(tx).toBe(claimTx);
        expect(inTx).toBe(true);
        return claimedRows;
      },
      markDone: async (executor: unknown, id: string) => {
        expect(executor).toBe(db);
        expect(inTx).toBe(false);
        doneIds.push(id);
      },
      recordFailure: async (executor: unknown, id: string, message: string) => {
        expect(executor).toBe(db);
        expect(inTx).toBe(false);
        failedIds.push({ id, message });
      },
    } as unknown as OutboxRepository;

    const searchService = {
      syncItem: async (itemId: string) => {
        dispatchedOutsideTx.push(!inTx);
        if (itemId === 'item-fail') {
          throw new Error('Meili unreachable');
        }
      },
    } as unknown as SearchService;

    const webhookAlert = {
      send: async () => {
        dispatchedOutsideTx.push(!inTx);
      },
    } as unknown as WebhookAlertAdapter;

    const service = new OutboxService(
      db,
      { WEB_BASE_URL: 'http://localhost:3000' } as Config,
      {} as EmailSender,
      createPinoLogger('silent', 'test'),
      outboxRepo,
      {} as ItemsRepository,
      searchService,
      webhookAlert,
    );

    const processed = await service.processBatch();
    expect(processed).toBe(3);
    expect(dispatchedOutsideTx).toEqual([true, true, true]);
    expect(doneIds).toEqual(['1', '3']);
    expect(failedIds).toEqual([{ id: '2', message: 'Meili unreachable' }]);
  });
});
