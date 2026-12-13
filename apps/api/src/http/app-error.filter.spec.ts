import {
  BadRequestException,
  ForbiddenException,
  InternalServerErrorException,
  MethodNotAllowedException,
  NotFoundException,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
  type ArgumentsHost,
} from '@nestjs/common';
import type { Logger } from 'pino';
import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../common/app-error.ts';
import { AppErrorFilter } from './app-error.filter.ts';

function invokeFilter(exception: unknown) {
  const loggerError = vi.fn();
  const logger = { error: loggerError } as unknown as Logger;
  const filter = new AppErrorFilter(logger);

  let statusCode = 0;
  let sentBody: unknown;
  const headers: Record<string, string> = {};

  const reply = {
    header(name: string, value: string) {
      headers[name] = value;
      return reply;
    },
    status(code: number) {
      statusCode = code;
      return reply;
    },
    send(body: unknown) {
      sentBody = body;
      return reply;
    },
  };

  const host = {
    switchToHttp: () => ({
      getRequest: () => ({ id: 'req-1', method: 'POST', url: '/v1/test' }),
      getResponse: () => reply,
    }),
  } as unknown as ArgumentsHost;

  filter.catch(exception, host);
  return { statusCode, headers, sentBody, loggerError };
}

describe('AppErrorFilter', () => {
  it('formats AppError using shared HTTP status and optional Retry-After header', () => {
    const res = invokeFilter(new AppError('RATE_LIMITED', { bucket: 'login' }, undefined, 45));
    expect(res.statusCode).toBe(429);
    expect(res.headers['Retry-After']).toBe('45');
    expect(res.sentBody).toEqual({
      error: {
        code: 'RATE_LIMITED',
        message: 'Rate limit exceeded',
        details: { bucket: 'login' },
      },
    });
    expect(res.loggerError).not.toHaveBeenCalled();
  });

  it('maps 4xx HttpExceptions (including 405 and 413) to structured error bodies without logging 500s', () => {
    expect(invokeFilter(new NotFoundException())).toMatchObject({
      statusCode: 404,
      sentBody: { error: { code: 'NOT_FOUND' } },
    });
    expect(invokeFilter(new BadRequestException())).toMatchObject({
      statusCode: 400,
      sentBody: { error: { code: 'VALIDATION_FAILED' } },
    });
    expect(invokeFilter(new UnsupportedMediaTypeException())).toMatchObject({
      statusCode: 400,
      sentBody: { error: { code: 'VALIDATION_FAILED' } },
    });
    expect(invokeFilter(new MethodNotAllowedException())).toMatchObject({
      statusCode: 405,
      sentBody: { error: { code: 'VALIDATION_FAILED', message: 'Method not allowed' } },
    });
    const tooLarge = invokeFilter(new PayloadTooLargeException());
    expect(tooLarge.statusCode).toBe(413);
    expect(tooLarge.sentBody).toEqual({
      error: { code: 'VALIDATION_FAILED', message: 'Request body is too large' },
    });
    expect(tooLarge.loggerError).not.toHaveBeenCalled();

    expect(invokeFilter(new ForbiddenException())).toMatchObject({
      statusCode: 403,
      sentBody: { error: { code: 'FORBIDDEN' } },
    });
  });

  it('logs and returns 500 INTERNAL for unhandled non-4xx exceptions', () => {
    const errRes = invokeFilter(new InternalServerErrorException('boom'));
    expect(errRes.statusCode).toBe(500);
    expect(errRes.sentBody).toEqual({
      error: { code: 'INTERNAL', message: 'Internal server error' },
    });
    expect(errRes.loggerError).toHaveBeenCalledTimes(1);

    const unknownRes = invokeFilter(new Error('unexpected failure'));
    expect(unknownRes.statusCode).toBe(500);
    expect(unknownRes.loggerError).toHaveBeenCalledTimes(1);
  });
});
