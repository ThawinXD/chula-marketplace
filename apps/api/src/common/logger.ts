import type { LoggerService } from '@nestjs/common';
import pino, { type Logger as PinoLogger } from 'pino';

export const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-internal-token"]',
  '*.sessionToken',
  '*.idToken',
  '*.contactLinks',
  '*.email',
];

export function createPinoLogger(level = 'info'): PinoLogger {
  return pino({
    level,
    redact: {
      paths: REDACT_PATHS,
      censor: '[REDACTED]',
    },
  });
}

/**
 * Thin NestJS LoggerService backed by pino JSON logs so application logs and Fastify request logs
 * share one logger instance and redaction policy.
 */
export class NestPinoLogger implements LoggerService {
  constructor(private readonly logger: PinoLogger) {}

  log(message: unknown, ...optionalParams: unknown[]): void {
    this.emit('info', message, optionalParams);
  }

  error(message: unknown, ...optionalParams: unknown[]): void {
    this.emit('error', message, optionalParams);
  }

  warn(message: unknown, ...optionalParams: unknown[]): void {
    this.emit('warn', message, optionalParams);
  }

  debug(message: unknown, ...optionalParams: unknown[]): void {
    this.emit('debug', message, optionalParams);
  }

  verbose(message: unknown, ...optionalParams: unknown[]): void {
    this.emit('trace', message, optionalParams);
  }

  fatal(message: unknown, ...optionalParams: unknown[]): void {
    this.emit('fatal', message, optionalParams);
  }

  private emit(level: 'info' | 'error' | 'warn' | 'debug' | 'trace' | 'fatal', message: unknown, params: unknown[]): void {
    const context = typeof params.at(-1) === 'string' ? (params.at(-1) as string) : undefined;
    const extra = context !== undefined ? params.slice(0, -1) : params;
    const bindings: Record<string, unknown> = {};
    if (context) bindings['context'] = context;
    if (extra.length === 1 && typeof extra[0] === 'object' && extra[0] !== null) {
      Object.assign(bindings, extra[0]);
    } else if (extra.length > 0) {
      bindings['extra'] = extra;
    }

    if (typeof message === 'string') {
      this.logger[level](bindings, message);
    } else {
      this.logger[level]({ ...bindings, payload: message });
    }
  }
}
