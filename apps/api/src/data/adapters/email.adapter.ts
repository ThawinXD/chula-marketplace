import { Inject, Injectable } from '@nestjs/common';
import type { Logger } from 'pino';
import { PINO_LOGGER } from '../../common/tokens.ts';

export type EmailMessage =
  | {
      kind: 'EXPIRY_REMINDER';
      to: string;
      itemId: string;
      title: string;
      priceThb: number;
      graceEndsAt: Date;
      renewUrl: string;
    }
  | {
      kind: 'LISTING_HIDDEN';
      to: string;
      itemId: string;
      title: string;
      priceThb: number;
    };

export interface EmailSender {
  send(message: EmailMessage): Promise<void>;
}

/**
 * Development email adapter behind EmailSender. Never logs recipient email addresses.
 */
@Injectable()
export class ConsoleEmailSender implements EmailSender {
  constructor(@Inject(PINO_LOGGER) private readonly logger: Logger) {}

  async send(message: EmailMessage): Promise<void> {
    this.logger.info({ kind: message.kind, itemId: message.itemId }, 'Email dispatched (console provider)');
  }
}

@Injectable()
export class NoopEmailSender implements EmailSender {
  async send(_message: EmailMessage): Promise<void> {
    // intentionally no-op
  }
}
