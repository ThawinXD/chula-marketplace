import {
  ERROR_DEFAULT_MESSAGE,
  ERROR_HTTP_STATUS,
  type ApiErrorBody,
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
      const status = exception.getStatus();
      if (status === 404) {
        const body: ApiErrorBody = {
          error: {
            code: 'NOT_FOUND',
            message: ERROR_DEFAULT_MESSAGE.NOT_FOUND,
          },
        };
        void reply.status(404).send(body);
        return;
      }
      if (status === 400 || status === 415) {
        const body: ApiErrorBody = {
          error: {
            code: 'VALIDATION_FAILED',
            message: ERROR_DEFAULT_MESSAGE.VALIDATION_FAILED,
          },
        };
        void reply.status(400).send(body);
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
