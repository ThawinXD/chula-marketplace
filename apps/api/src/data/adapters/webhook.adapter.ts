import { Inject, Injectable } from '@nestjs/common';
import type { Logger } from 'pino';
import type { Config } from '../../common/config.ts';
import { CONFIG, PINO_LOGGER } from '../../common/tokens.ts';

export interface AdminAlertPayload {
  kind: string;
  itemId?: string;
  message: string;
}

@Injectable()
export class WebhookAlertAdapter {
  constructor(
    @Inject(CONFIG) private readonly config: Config,
    @Inject(PINO_LOGGER) private readonly logger: Logger,
  ) {}

  /** Posts IDs and operational text (never personal data) to the configured admin alert webhook. */
  async send(payload: AdminAlertPayload): Promise<void> {
    const url = this.config.ADMIN_ALERT_WEBHOOK_URL;
    if (!url) {
      this.logger.info({ kind: payload.kind, itemId: payload.itemId }, 'Admin alert skipped (webhook not configured)');
      return;
    }

    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        content: `[${payload.kind}]${payload.itemId ? ` item=${payload.itemId}` : ''} ${payload.message}`,
      }),
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) {
      throw new Error(`Admin alert webhook failed with HTTP ${response.status}`);
    }
  }
}
