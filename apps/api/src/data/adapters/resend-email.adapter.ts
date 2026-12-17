import { Inject, Injectable } from '@nestjs/common';
import type { Logger } from 'pino';
import type { Config } from '../../common/config.ts';
import { CONFIG, PINO_LOGGER } from '../../common/tokens.ts';
import { renderEmail } from './email-templates.ts';
import { EmailUnsubscribeLinks } from './email-unsubscribe.ts';
import {
  emailLogFields,
  unsubscribeTargetOf,
  PermanentEmailError,
  type EmailMessage,
  type EmailSender,
  type EmailSendOptions,
} from './email.adapter.ts';

export const RESEND_SEND_URL = 'https://api.resend.com/emails';
const REQUEST_TIMEOUT_MS = 10_000;

/** Resend's error names are short snake_case words; anything else is not logged. */
const PROVIDER_ERROR_NAME = /^[a-z][a-z0-9_]{0,63}$/;

/**
 * Sends email through Resend's HTTP API.
 *
 * Nothing it logs or throws contains the recipient's address or the message body: Resend's
 * error messages can echo the address, so only the HTTP status and Resend's error name are kept.
 */
@Injectable()
export class ResendEmailSender implements EmailSender {
  private readonly apiKey: string;
  private readonly from: string;
  private readonly unsubscribeLinks: EmailUnsubscribeLinks;

  constructor(
    @Inject(CONFIG) private readonly config: Config,
    @Inject(PINO_LOGGER) private readonly logger: Logger,
  ) {
    if (!config.EMAIL_API_KEY || !config.EMAIL_FROM || !config.EMAIL_UNSUBSCRIBE_SECRET) {
      throw new Error('EMAIL_PROVIDER=resend needs EMAIL_API_KEY, EMAIL_FROM and EMAIL_UNSUBSCRIBE_SECRET');
    }
    this.apiKey = config.EMAIL_API_KEY;
    this.from = config.EMAIL_FROM;
    this.unsubscribeLinks = new EmailUnsubscribeLinks(config);
  }

  async send(message: EmailMessage, options?: EmailSendOptions): Promise<void> {
    const target = unsubscribeTargetOf(message);
    const unsubscribe = target ? this.unsubscribeLinks.unsubscribeUrls(target.userId, target.category) : null;
    const { subject, html, text } = renderEmail(message, { webBaseUrl: this.config.WEB_BASE_URL, unsubscribe });
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.apiKey}`,
      'Content-Type': 'application/json',
    };
    if (options?.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey;

    let response: Response;
    try {
      response = await fetch(RESEND_SEND_URL, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          from: this.from,
          to: [message.to],
          subject,
          html,
          text,
          // One-click unsubscribe (RFC 8058): mail clients show an "Unsubscribe" button that posts
          // "List-Unsubscribe=One-Click" to this URL. The welcome email has none.
          ...(unsubscribe
            ? {
                headers: {
                  'List-Unsubscribe': `<${unsubscribe.oneClickUrl}>`,
                  'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
                },
              }
            : {}),
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      // Timeouts and network failures: retryable. Only the error's name is kept.
      const name = error instanceof Error ? error.name : 'UnknownError';
      throw new Error(`Email provider request failed (${name})`);
    }

    const body = (await response.json().catch(() => null)) as { id?: unknown; name?: unknown } | null;
    if (response.ok) {
      this.logger.info(
        {
          ...emailLogFields(message),
          providerId: typeof body?.id === 'string' ? body.id : undefined,
        },
        'Email sent (resend)',
      );
      return;
    }

    const providerError =
      typeof body?.name === 'string' && PROVIDER_ERROR_NAME.test(body.name) ? body.name : undefined;
    if (isPermanent(response.status, providerError)) {
      throw new PermanentEmailError(response.status, providerError);
    }
    throw new Error(
      `Email provider failed with HTTP ${response.status}${providerError ? ` ${providerError}` : ''}`,
    );
  }
}

/**
 * A 4xx means this request can never succeed (bad recipient, invalid field), except:
 * - 429: rate limit or daily/monthly quota; it clears by itself.
 * - 401/403: our API key or sending domain is wrong (revoked key, domain not verified). That is
 *   an operator problem, not this message's: keep retrying so nothing is lost, and the nightly
 *   stuck-outbox alert reports it.
 * - 408 and 409 concurrent_idempotent_requests: try again later.
 * Everything else (5xx, unknown) is retried.
 */
function isPermanent(status: number, providerError: string | undefined): boolean {
  if (status < 400 || status >= 500) return false;
  if (status === 401 || status === 403 || status === 408 || status === 429) return false;
  if (status === 409 && providerError === 'concurrent_idempotent_requests') return false;
  return true;
}
