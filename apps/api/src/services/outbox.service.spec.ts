import type { Db } from '@chula-marketplace/db';
import { describe, expect, it } from 'vitest';
import type { Config } from '../common/config.ts';
import { createLimiters } from '../common/limiters.ts';
import { createPinoLogger } from '../common/logger.ts';
import type { EmailVerificationCodes } from '../data/adapters/email-verification-code.ts';
import {
  PermanentEmailError,
  type EmailMessage,
  type EmailSender,
  type EmailSendOptions,
} from '../data/adapters/email.adapter.ts';
import type { WebhookAlertAdapter } from '../data/adapters/webhook.adapter.ts';
import type { ItemEmailContextRow, ItemsRepository } from '../data/repositories/items.repository.ts';
import type { NotificationEmailsRepository } from '../data/repositories/notification-emails.repository.ts';
import type { ClaimedOutboxRow, OutboxRepository } from '../data/repositories/outbox.repository.ts';
import type { UserWelcomeEmailRow, UsersRepository } from '../data/repositories/users.repository.ts';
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
      {} as UsersRepository,
      {} as NotificationEmailsRepository,
      {} as EmailVerificationCodes,
      createLimiters(),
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
          removalReason: null,
          sellerEmail: RECIPIENT,
          sellerName: 'ณัฐ',
          sellerStatus: 'ACTIVE',
          sellerId: 'seller-1',
          sellerEmailExpiryReminders: true,
          sellerEmailModerationNotices: true,
        },
        'item-expired': {
          itemId: 'item-expired',
          title: 'หนังสือ',
          priceThb: 250,
          itemStatus: 'ACTIVE',
          expiresAt: new Date(Date.now() - 3_600_000),
          removalReason: null,
          sellerEmail: RECIPIENT,
          sellerName: null,
          sellerStatus: 'ACTIVE',
          sellerId: 'seller-1',
          sellerEmailExpiryReminders: true,
          sellerEmailModerationNotices: true,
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
        {} as UsersRepository,
        {} as NotificationEmailsRepository,
        {} as EmailVerificationCodes,
        createLimiters(),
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
      expect(sent[0]!.message).toMatchObject({
        kind: 'LISTING_HIDDEN',
        to: RECIPIENT,
        recipientName: 'ณัฐ',
        userId: 'seller-1',
        category: 'moderation',
      });
      expect(sent[1]!.message).toMatchObject({
        kind: 'EXPIRY_REMINDER',
        userId: 'seller-1',
        category: 'expiry',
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

  describe('welcome and listing-removed emails', () => {
    const RECIPIENT = 'nat.s@student.chula.ac.th';

    const activeUser: UserWelcomeEmailRow = {
      userId: 'user-new',
      email: RECIPIENT,
      name: 'ณัฐ',
      isChulaVerified: true,
      status: 'ACTIVE',
    };
    const removedItem: ItemEmailContextRow = {
      itemId: 'item-removed',
      title: 'พัดลม',
      priceThb: 350,
      itemStatus: 'REMOVED_BY_ADMIN',
      expiresAt: new Date(Date.now() + 86_400_000),
      removalReason: 'PROHIBITED_ITEM',
      sellerEmail: RECIPIENT,
      sellerName: null,
      sellerStatus: 'ACTIVE',
      sellerId: 'seller-1',
      sellerEmailExpiryReminders: true,
      sellerEmailModerationNotices: true,
    };

    function setup(opts: {
      rows: ClaimedOutboxRow[];
      users?: Record<string, UserWelcomeEmailRow>;
      items?: Record<string, ItemEmailContextRow>;
    }) {
      const sent: Array<{ message: EmailMessage; options?: EmailSendOptions }> = [];
      const doneIds: string[] = [];
      const logs: string[] = [];
      const db = {
        transaction: () => ({ execute: async <T>(fn: (tx: unknown) => Promise<T>) => fn({}) }),
      } as unknown as Db;
      const outboxRepo = {
        claimDueBatch: async () => opts.rows,
        markDone: async (_db: unknown, id: string) => {
          doneIds.push(id);
        },
        recordFailure: async () => {
          throw new Error('unexpected failure');
        },
      } as unknown as OutboxRepository;
      const itemsRepo = {
        findEmailContext: async (_db: unknown, itemId: string) => opts.items?.[itemId] ?? null,
      } as unknown as ItemsRepository;
      const usersRepo = {
        findWelcomeEmailContext: async (_db: unknown, userId: string) => opts.users?.[userId] ?? null,
      } as unknown as UsersRepository;
      const logger = createPinoLogger('silent', 'test');
      for (const level of ['warn', 'info', 'error'] as const) {
        logger[level] = ((...args: unknown[]) => {
          logs.push(JSON.stringify(args));
        }) as never;
      }
      const service = new OutboxService(
        db,
        { WEB_BASE_URL: 'http://localhost:3000', MAX_ACTIVE_LISTINGS: 8 } as Config,
        {
          send: async (message, options) => {
            sent.push({ message, options });
          },
        },
        logger,
        outboxRepo,
        itemsRepo,
        {} as SearchService,
        {} as WebhookAlertAdapter,
        usersRepo,
        {} as NotificationEmailsRepository,
        {} as EmailVerificationCodes,
        createLimiters(),
      );
      return { service, sent, doneIds, logs };
    }

    it('builds the welcome email from the account at send time and the live quota', async () => {
      const { service, sent, doneIds } = setup({
        rows: [{ id: '201', topic: 'EMAIL_WELCOME', payload: { userId: 'user-new' }, attempts: 0 }],
        users: { 'user-new': activeUser },
      });
      await service.processBatch();
      expect(sent).toEqual([
        {
          message: {
            kind: 'WELCOME',
            to: RECIPIENT,
            recipientName: 'ณัฐ',
            userId: 'user-new',
            chulaVerified: true,
            maxActiveListings: 8,
            listingDays: 14,
          },
          options: { idempotencyKey: 'outbox-201' },
        },
      ]);
      expect(doneIds).toEqual(['201']);
    });

    it.each([
      ['erased', { ...activeUser, status: 'DELETED' as const, email: null, name: null }],
      ['banned', { ...activeUser, status: 'BANNED' as const }],
      ['without an email address', { ...activeUser, email: null }],
    ])('skips the welcome email for an account %s, completing the row', async (_label, user) => {
      const { service, sent, doneIds } = setup({
        rows: [{ id: '202', topic: 'EMAIL_WELCOME', payload: { userId: 'user-new' }, attempts: 0 }],
        users: { 'user-new': user },
      });
      await service.processBatch();
      expect(sent).toEqual([]);
      expect(doneIds).toEqual(['202']);
    });

    it('skips the welcome email when the account row is gone', async () => {
      const { service, sent, doneIds } = setup({
        rows: [{ id: '203', topic: 'EMAIL_WELCOME', payload: { userId: 'user-gone' }, attempts: 0 }],
      });
      await service.processBatch();
      expect(sent).toEqual([]);
      expect(doneIds).toEqual(['203']);
    });

    it('builds the listing-removed email with the removal reason read at send time', async () => {
      const { service, sent, doneIds, logs } = setup({
        rows: [
          { id: '301', topic: 'EMAIL_LISTING_REMOVED', payload: { itemId: 'item-removed' }, attempts: 1 },
        ],
        items: { 'item-removed': removedItem },
      });
      await service.processBatch();
      expect(sent).toEqual([
        {
          message: {
            kind: 'LISTING_REMOVED',
            to: RECIPIENT,
            recipientName: null,
            userId: 'seller-1',
            category: 'moderation',
            itemId: 'item-removed',
            title: 'พัดลม',
            priceThb: 350,
            removalReason: 'PROHIBITED_ITEM',
          },
          options: { idempotencyKey: 'outbox-301' },
        },
      ]);
      expect(doneIds).toEqual(['301']);
      expect(logs.join('')).not.toContain(RECIPIENT);
    });

    it.each([
      ['the listing was restored', { ...removedItem, itemStatus: 'ACTIVE' as const, removalReason: null }],
      ['the listing was purged', { ...removedItem, itemStatus: 'PURGED' as const }],
      ['the seller was banned', { ...removedItem, sellerStatus: 'BANNED' as const }],
      ['the seller was erased', { ...removedItem, sellerStatus: 'DELETED' as const, sellerEmail: null }],
      ['the removal came from a ban', { ...removedItem, removalReason: 'SELLER_BANNED' as const }],
    ])('skips the listing-removed email when %s', async (_label, item) => {
      const { service, sent, doneIds } = setup({
        rows: [
          { id: '302', topic: 'EMAIL_LISTING_REMOVED', payload: { itemId: 'item-removed' }, attempts: 0 },
        ],
        items: { 'item-removed': item },
      });
      await service.processBatch();
      expect(sent).toEqual([]);
      expect(doneIds).toEqual(['302']);
    });
  });

  describe('email preferences', () => {
    const RECIPIENT = 'opted.out@student.chula.ac.th';
    const base: ItemEmailContextRow = {
      itemId: 'item-x',
      title: 'พัดลม',
      priceThb: 350,
      itemStatus: 'ACTIVE',
      expiresAt: new Date(Date.now() - 3_600_000),
      removalReason: null,
      sellerEmail: RECIPIENT,
      sellerName: null,
      sellerStatus: 'ACTIVE',
      sellerId: 'seller-1',
      sellerEmailExpiryReminders: true,
      sellerEmailModerationNotices: true,
    };
    const items: Record<string, ItemEmailContextRow> = {
      'item-expired': { ...base, itemId: 'item-expired' },
      'item-hidden': {
        ...base,
        itemId: 'item-hidden',
        itemStatus: 'UNDER_REVIEW',
        expiresAt: new Date(Date.now() + 86_400_000),
      },
      'item-removed': {
        ...base,
        itemId: 'item-removed',
        itemStatus: 'REMOVED_BY_ADMIN',
        removalReason: 'SPAM',
      },
    };
    const rows: ClaimedOutboxRow[] = [
      { id: '401', topic: 'EMAIL_EXPIRY_REMINDER', payload: { itemId: 'item-expired' }, attempts: 0 },
      { id: '402', topic: 'EMAIL_LISTING_HIDDEN', payload: { itemId: 'item-hidden' }, attempts: 0 },
      { id: '403', topic: 'EMAIL_LISTING_REMOVED', payload: { itemId: 'item-removed' }, attempts: 0 },
      { id: '404', topic: 'EMAIL_WELCOME', payload: { userId: 'seller-1' }, attempts: 0 },
    ];

    function run(prefs: { expiry: boolean; moderation: boolean }) {
      const withPrefs = Object.fromEntries(
        Object.entries(items).map(([id, row]) => [
          id,
          { ...row, sellerEmailExpiryReminders: prefs.expiry, sellerEmailModerationNotices: prefs.moderation },
        ]),
      );
      const sent: EmailMessage[] = [];
      const doneIds: string[] = [];
      const infos: unknown[] = [];
      const logger = createPinoLogger('silent', 'test');
      logger.info = ((obj: unknown) => {
        infos.push(obj);
      }) as never;
      const service = new OutboxService(
        { transaction: () => ({ execute: async <T>(fn: (tx: unknown) => Promise<T>) => fn({}) }) } as unknown as Db,
        { WEB_BASE_URL: 'http://localhost:3000', MAX_ACTIVE_LISTINGS: 5 } as Config,
        { send: async (message) => void sent.push(message) },
        logger,
        {
          claimDueBatch: async () => rows,
          markDone: async (_db: unknown, id: string) => void doneIds.push(id),
          recordFailure: async () => {
            throw new Error('unexpected failure');
          },
        } as unknown as OutboxRepository,
        { findEmailContext: async (_db: unknown, id: string) => withPrefs[id] ?? null } as unknown as ItemsRepository,
        {} as SearchService,
        {} as WebhookAlertAdapter,
        {
          findWelcomeEmailContext: async () => ({
            userId: 'seller-1',
            email: RECIPIENT,
            name: null,
            isChulaVerified: false,
            status: 'ACTIVE',
          }),
        } as unknown as UsersRepository,
        {} as NotificationEmailsRepository,
        {} as EmailVerificationCodes,
        createLimiters(),
      );
      return { service, sent, doneIds, infos };
    }

    it('sends every email while both preferences are on', async () => {
      const { service, sent, doneIds } = run({ expiry: true, moderation: true });
      await service.processBatch();
      expect(sent.map((m) => m.kind)).toEqual(['EXPIRY_REMINDER', 'LISTING_HIDDEN', 'LISTING_REMOVED', 'WELCOME']);
      expect(doneIds).toEqual(['401', '402', '403', '404']);
    });

    it('skips only the expiry reminder when expiry reminders are off, logging why without the address', async () => {
      const { service, sent, doneIds, infos } = run({ expiry: false, moderation: true });
      await service.processBatch();
      expect(sent.map((m) => m.kind)).toEqual(['LISTING_HIDDEN', 'LISTING_REMOVED', 'WELCOME']);
      expect(doneIds).toEqual(['401', '402', '403', '404']);
      expect(infos).toContainEqual({
        outboxId: '401',
        topic: 'EMAIL_EXPIRY_REMINDER',
        kind: 'EXPIRY_REMINDER',
        itemId: 'item-expired',
        reason: 'opted_out',
      });
      expect(JSON.stringify(infos)).not.toContain(RECIPIENT);
    });

    it('skips the hidden and removed notices when moderation notices are off', async () => {
      const { service, sent, doneIds, infos } = run({ expiry: true, moderation: false });
      await service.processBatch();
      expect(sent.map((m) => m.kind)).toEqual(['EXPIRY_REMINDER', 'WELCOME']);
      expect(doneIds).toEqual(['401', '402', '403', '404']);
      expect(infos.filter((i) => (i as { reason?: string }).reason === 'opted_out')).toEqual([
        { outboxId: '402', topic: 'EMAIL_LISTING_HIDDEN', kind: 'LISTING_HIDDEN', itemId: 'item-hidden', reason: 'opted_out' },
        { outboxId: '403', topic: 'EMAIL_LISTING_REMOVED', kind: 'LISTING_REMOVED', itemId: 'item-removed', reason: 'opted_out' },
      ]);
    });

    it('never skips the welcome email, whatever the preferences', async () => {
      const { service, sent } = run({ expiry: false, moderation: false });
      await service.processBatch();
      expect(sent.map((m) => m.kind)).toEqual(['WELCOME']);
    });
  });
});
