import {
  ERROR_DEFAULT_MESSAGE,
  ERROR_HTTP_STATUS,
  type ApiErrorBody,
  type ErrorCode,
} from '@chula-marketplace/shared';
import {
  Catch,
  HttpException,
  Inject,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import type { Logger } from 'pino';
import { AppError } from '../common/app-error.ts';
import { PINO_LOGGER } from '../common/tokens.ts';
import type { ApiRequest } from './request.types.ts';

const HTTP_EXCEPTION_DEFAULTS: Readonly<Record<number, { status: number; code: ErrorCode; message?: string }>> = {
  400: { status: 400, code: 'VALIDATION_FAILED' },
  401: { status: 401, code: 'UNAUTHENTICATED' },
  403: { status: 403, code: 'FORBIDDEN' },
  404: { status: 404, code: 'NOT_FOUND' },
  405: { status: 405, code: 'VALIDATION_FAILED', message: 'Method not allowed' },
  409: { status: 409, code: 'INVALID_STATE' },
  413: { status: 413, code: 'VALIDATION_FAILED', message: 'Request body is too large' },
  415: { status: 400, code: 'VALIDATION_FAILED' },
  429: { status: 429, code: 'RATE_LIMITED' },
};

function mapClientHttpException(
  status: number,
): { status: number; body: ApiErrorBody } | null {
  const mapped = HTTP_EXCEPTION_DEFAULTS[status];
  if (mapped) {
    return {
      status: mapped.status,
      body: {
        error: {
          code: mapped.code,
          message: mapped.message ?? ERROR_DEFAULT_MESSAGE[mapped.code],
        },
      },
    };
  }
  if (status >= 400 && status < 500) {
    return {
      status,
      body: {
        error: {
          code: 'VALIDATION_FAILED',
          message: ERROR_DEFAULT_MESSAGE.VALIDATION_FAILED,
        },
      },
    };
  }
  return null;
}

@Catch()
export class AppErrorFilter implements ExceptionFilter {
  constructor(@Inject(PINO_LOGGER) private readonly logger: Logger) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const req = http.getRequest<ApiRequest>();
    const reply = http.getResponse<FastifyReply>();

    if (exception instanceof AppError) {
      if (exception.retryAfterSeconds !== undefined) {
        reply.header('Retry-After', String(exception.retryAfterSeconds));
      }
      const body: ApiErrorBody = {
        error: {
          code: exception.code,
          message: exception.message,
          ...(exception.details !== undefined ? { details: exception.details } : {}),
        },
      };
      void reply.status(ERROR_HTTP_STATUS[exception.code]).send(body);
      return;
    }

    if (exception instanceof HttpException) {
      const mapped = mapClientHttpException(exception.getStatus());
      if (mapped) {
        void reply.status(mapped.status).send(mapped.body);
        return;
      }
    }

    this.logger.error(
      {
        err: exception,
        requestId: req.id,
        method: req.method,
        url: req.url,
      },
      'Unhandled API exception',
    );

    const body: ApiErrorBody = {
      error: {
        code: 'INTERNAL',
        message: ERROR_DEFAULT_MESSAGE.INTERNAL,
      },
    };
    void reply.status(500).send(body);
  }
}
