import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import pino from 'pino';
import { describe, expect, it } from 'vitest';
import { CommonModule } from './common.module.ts';
import { parseConfig } from './config.ts';
import { createPinoLogger, REDACT_PATHS } from './logger.ts';
import { CONFIG, PINO_LOGGER } from './tokens.ts';

const VALID_BASE_ENV: NodeJS.ProcessEnv = {
  DATABASE_URL: 'postgres://app_api:secret@127.0.0.1:55432/marketplace',
  INTERNAL_API_TOKENS: 'token-1',
  GOOGLE_CLIENT_ID: 'client-id.apps.googleusercontent.com',
  S3_INTERNAL_ENDPOINT: 'http://127.0.0.1:3900',
  S3_PUBLIC_UPLOAD_ENDPOINT: 'http://127.0.0.1:3900',
  S3_ACCESS_KEY_ID: 'GK0123456789abcdef01234567',
  S3_SECRET_ACCESS_KEY: 'a'.repeat(64),
  IMG_PUBLIC_BASE: 'http://img.localhost:3902',
  MEILI_URL: 'http://127.0.0.1:7700',
  MEILI_SEARCH_KEY: 'search-key',
  MEILI_WRITE_KEY: 'write-key',
  WEB_BASE_URL: 'http://localhost:3000',
};

describe('Logger redaction & CommonModule.forRuntime', () => {
  it('redacts sensitive fields at top-level and nested depths alongside headers', () => {
    const chunks: string[] = [];
    const log = pino(
      { redact: { paths: REDACT_PATHS, censor: '[REDACTED]' } },
      { write: (chunk: string) => { chunks.push(chunk); } },
    );

    log.info(
      {
        email: 'top@student.chula.ac.th',
        sessionToken: 'top-session',
        idToken: 'top-id',
        googleId: 'top-google',
        contactLinks: { line: 'top_line' },
        defaultContactLinks: { instagram: 'top_ig' },
        depth1: { email: 'd1@student.chula.ac.th', sessionToken: 'd1-session' },
        depth2: { nested: { email: 'd2@student.chula.ac.th', contactLinks: { line: 'd2_line' } } },
        depth3: { a: { b: { googleId: 'd3-google', idToken: 'd3-id' } } },
        req: {
          headers: {
            authorization: 'Session secret-tok',
            cookie: 'sid=abc',
            'x-internal-token': 'internal-secret',
          },
        },
      },
      'redaction check',
    );

    const serialized = chunks.join('');
    expect(serialized).not.toContain('top@student.chula.ac.th');
    expect(serialized).not.toContain('top-session');
    expect(serialized).not.toContain('top-id');
    expect(serialized).not.toContain('top-google');
    expect(serialized).not.toContain('top_line');
    expect(serialized).not.toContain('top_ig');
    expect(serialized).not.toContain('d1@student.chula.ac.th');
    expect(serialized).not.toContain('d1-session');
    expect(serialized).not.toContain('d2@student.chula.ac.th');
    expect(serialized).not.toContain('d2_line');
    expect(serialized).not.toContain('d3-google');
    expect(serialized).not.toContain('d3-id');
    expect(serialized).not.toContain('secret-tok');
    expect(serialized).not.toContain('sid=abc');
    expect(serialized).not.toContain('internal-secret');
  });

  it('shares the exact bootstrap Config and PinoLogger instances via CommonModule.forRuntime', async () => {
    const config = parseConfig(VALID_BASE_ENV);
    const logger = createPinoLogger('silent', 'test');

    const moduleRef = await Test.createTestingModule({
      imports: [CommonModule.forRuntime(config, logger)],
    }).compile();

    try {
      expect(moduleRef.get(CONFIG)).toBe(config);
      expect(moduleRef.get(PINO_LOGGER)).toBe(logger);
    } finally {
      await moduleRef.close();
    }
  });
});
