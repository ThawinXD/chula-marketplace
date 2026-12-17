import type { Db } from '@chula-marketplace/db';
import { describe, expect, it } from 'vitest';
import type { Config } from '../common/config.ts';
import { createPinoLogger } from '../common/logger.ts';
import {
  PermanentEmailError,
  type EmailMessage,
  type EmailSender,
  type EmailSendOptions,
} from '../data/adapters/email.adapter.ts';
import type { WebhookAlertAdapter } from '../data/adapters/webhook.adapter.ts';
import type { ItemEmailContextRow, ItemsRepository } from '../data/repositories/items.repository.ts';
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

  describe('email topics', () => {
    const RECIPIENT = 'seller.private@student.chula.ac.th';

    function setup(sendImpl: (message: EmailMessage, options?: EmailSendOptions) => Promise<void>) {
      const rows: ClaimedOutboxRow[] = [
        { id: '101', topic: 'EMAIL_LISTING_HIDDEN', payload: { itemId: 'item-hidden' }, attempts: 0 },
        { id: '102', topic: 'EMAIL_EXPIRY_REMINDER', payload: { itemId: 'item-expired' }, attempts: 3 },
      ];
      const contexts: Record<string, ItemEmailContextRow> = {
        'item-hidden': {
          itemId: 'item-hidden',
          title: 'โต๊ะ',
          priceThb: 180,
          itemStatus: 'UNDER_REVIEW',
          expiresAt: new Date(Date.now() + 86_400_000),
          sellerEmail: RECIPIENT,
          sellerName: 'ณัฐ',
          sellerStatus: 'ACTIVE',
        },
        'item-expired': {
          itemId: 'item-expired',
          title: 'หนังสือ',
          priceThb: 250,
          itemStatus: 'ACTIVE',
          expiresAt: new Date(Date.now() - 3_600_000),
          sellerEmail: RECIPIENT,
          sellerName: null,
          sellerStatus: 'ACTIVE',
        },
      };
      const sent: Array<{ message: EmailMessage; options?: EmailSendOptions }> = [];
      const doneIds: string[] = [];
      const failed: Array<{ id: string; message: string }> = [];
      const logs: string[] = [];

      const db = {
        transaction: () => ({ execute: async <T>(fn: (tx: unknown) => Promise<T>) => fn({}) }),
      } as unknown as Db;
      const outboxRepo = {
        claimDueBatch: async () => rows,
        markDone: async (_db: unknown, id: string) => {
          doneIds.push(id);
        },
        recordFailure: async (_db: unknown, id: string, message: string) => {
          failed.push({ id, message });
        },
      } as unknown as OutboxRepository;
      const itemsRepo = {
        findEmailContext: async (_db: unknown, itemId: string) => contexts[itemId] ?? null,
      } as unknown as ItemsRepository;
      const emailSender: EmailSender = {
        send: async (message, options) => {
          sent.push({ message, options });
          await sendImpl(message, options);
        },
      };
      const logger = createPinoLogger('silent', 'test');
      for (const level of ['warn', 'info', 'error'] as const) {
        logger[level] = ((...args: unknown[]) => {
          logs.push(JSON.stringify(args));
        }) as never;
      }

      const service = new OutboxService(
        db,
        { WEB_BASE_URL: 'http://localhost:3000/' } as Config,
        emailSender,
        logger,
        outboxRepo,
        itemsRepo,
        {} as SearchService,
        {} as WebhookAlertAdapter,
      );
      return { service, sent, doneIds, failed, logs };
    }

    it('sends with the outbox row ID as the idempotency key and the seller name read at send time', async () => {
      const { service, sent, doneIds, failed } = setup(async () => {});
      await service.processBatch();
      expect(sent.map((s) => s.options)).toEqual([
        { idempotencyKey: 'outbox-101' },
        { idempotencyKey: 'outbox-102' },
      ]);
      expect(sent[0]!.message).toMatchObject({ kind: 'LISTING_HIDDEN', to: RECIPIENT, recipientName: 'ณัฐ' });
      expect(sent[1]!.message).toMatchObject({
        kind: 'EXPIRY_REMINDER',
        recipientName: null,
        renewUrl: 'http://localhost:3000/me/listings?tab=expired',
      });
      expect(doneIds).toEqual(['101', '102']);
      expect(failed).toEqual([]);
    });

    it('completes a permanently rejected email without retrying, logging no address', async () => {
      const { service, doneIds, failed, logs } = setup(async () => {
        throw new PermanentEmailError(422, 'validation_error');
      });
      await service.processBatch();
      expect(doneIds).toEqual(['101', '102']);
      expect(failed).toEqual([]);
      const warning = logs.find((l) => l.includes('rejected permanently'));
      expect(warning).toBeDefined();
      expect(JSON.parse(warning!)[0]).toEqual({
        outboxId: '101',
        topic: 'EMAIL_LISTING_HIDDEN',
        kind: 'LISTING_HIDDEN',
        status: 422,
        providerError: 'validation_error',
      });
      expect(logs.join('')).not.toContain(RECIPIENT);
    });

    it('reschedules a transient failure with backoff', async () => {
      const { service, doneIds, failed, logs } = setup(async (message) => {
        if (message.kind === 'EXPIRY_REMINDER') throw new Error('Email provider failed with HTTP 429 rate_limit_exceeded');
      });
      await service.processBatch();
      expect(doneIds).toEqual(['101']);
      expect(failed).toEqual([{ id: '102', message: 'Email provider failed with HTTP 429 rate_limit_exceeded' }]);
      expect(logs.join('')).not.toContain(RECIPIENT);
    });
  });
});
