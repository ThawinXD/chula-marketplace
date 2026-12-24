import type { EmailCategory, RemovalReason } from '@chula-marketplace/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { Logger } from 'pino';
import { PINO_LOGGER } from '../../common/tokens.ts';

export type EmailMessage =
  | {
      kind: 'EXPIRY_REMINDER';
      to: string;
      /** The seller's nickname or Google name, read at send time; null when there is none. */
      recipientName?: string | null;
      /** The seller: with `category`, what the unsubscribe link turns off. */
      userId: string;
      category: 'expiry';
      itemId: string;
      title: string;
      priceThb: number;
      graceEndsAt: Date;
      renewUrl: string;
    }
  | {
      kind: 'LISTING_HIDDEN';
      to: string;
      recipientName?: string | null;
      userId: string;
      category: 'moderation';
      itemId: string;
      title: string;
      priceThb: number;
    }
  | {
      kind: 'LISTING_REMOVED';
      to: string;
      recipientName?: string | null;
      userId: string;
      category: 'moderation';
      itemId: string;
      title: string;
      priceThb: number;
      removalReason: RemovalReason;
    }
  | {
      kind: 'WELCOME';
      to: string;
      recipientName?: string | null;
      userId: string;
      /** Shows the "verified Chula student" callout. */
      chulaVerified: boolean;
      /** The live quota and listing length, so the email matches what the site enforces. */
      maxActiveListings: number;
      listingDays: number;
    }
  | {
      kind: 'ADDRESS_CODE';
      to: string;
      userId: string;
      code: string;
      expiresAt: Date;
    };

/**
 * What may be logged about a message: its kind and the ID it is about (the listing, or for the
 * welcome and verification-code emails the account). Never the address, the name or the body.
 */
export function emailLogFields(
  message: EmailMessage,
): { kind: EmailMessage['kind']; itemId: string } | { kind: EmailMessage['kind']; userId: string } {
  return message.kind === 'WELCOME' || message.kind === 'ADDRESS_CODE'
    ? { kind: message.kind, userId: message.userId }
    : { kind: message.kind, itemId: message.itemId };
}

/**
 * Who and which category an email's unsubscribe link is for, or null for an email that can't be
 * unsubscribed from (welcome and verification-code emails).
 */
export function unsubscribeTargetOf(
  message: EmailMessage,
): { userId: string; category: EmailCategory } | null {
  return message.kind === 'WELCOME' || message.kind === 'ADDRESS_CODE'
    ? null
    : { userId: message.userId, category: message.category };
}

export interface EmailSendOptions {
  /** Lets the provider drop a repeat of a request it has already accepted, so retries never send twice. */
  idempotencyKey?: string;
}

export interface EmailSender {
  send(message: EmailMessage, options?: EmailSendOptions): Promise<void>;
}

/**
 * The provider refused this message and sending it again will not change that (an invalid
 * recipient, a request it can't accept). The outbox drops the message instead of retrying it.
 * The message carries the HTTP status and the provider's error name only, never the recipient.
 */
export class PermanentEmailError extends Error {
  constructor(
    readonly status: number,
    readonly providerError: string | undefined,
  ) {
    super(
      `Email provider rejected the message (HTTP ${status}${providerError ? ` ${providerError}` : ''})`,
    );
    this.name = 'PermanentEmailError';
  }
}

/**
 * Development email adapter behind EmailSender. Never logs recipient email addresses.
 */
@Injectable()
export class ConsoleEmailSender implements EmailSender {
  constructor(
    @Inject(PINO_LOGGER) private readonly logger: Logger,
    private readonly logCodes = false,
  ) {}

  async send(message: EmailMessage, _options?: EmailSendOptions): Promise<void> {
    const fields =
      this.logCodes && message.kind === 'ADDRESS_CODE'
        ? { ...emailLogFields(message), code: message.code }
        : emailLogFields(message);
    this.logger.info(fields, 'Email dispatched (console provider)');
  }
}

@Injectable()
export class NoopEmailSender implements EmailSender {
  async send(_message: EmailMessage, _options?: EmailSendOptions): Promise<void> {
    // intentionally no-op
  }
}
