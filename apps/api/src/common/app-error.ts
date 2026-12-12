import { ERROR_DEFAULT_MESSAGE, type ErrorCode } from '@chula-marketplace/shared';

/**
 * Domain error thrown by services and pipes.
 * AppErrorFilter is the single place that turns ErrorCode into an HTTP status and response body.
 */
export class AppError extends Error {
  readonly code: ErrorCode;
  readonly details: Record<string, unknown> | undefined;
  readonly retryAfterSeconds: number | undefined;

  constructor(
    code: ErrorCode,
    details?: Record<string, unknown>,
    message?: string,
    retryAfterSeconds?: number,
  ) {
    super(message ?? ERROR_DEFAULT_MESSAGE[code]);
    this.name = 'AppError';
    this.code = code;
    this.details = details;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}
