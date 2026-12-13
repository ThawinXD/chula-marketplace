import { describe, expect, it } from 'vitest';
import { parseConfig } from './config.ts';

const VALID_BASE_ENV: NodeJS.ProcessEnv = {
  DATABASE_URL: 'postgres://app_api:secret@127.0.0.1:55432/marketplace',
  INTERNAL_API_TOKENS: 'token-current, token-previous',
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

describe('parseConfig', () => {
  it('applies defaults (including port 8080) and parses dual internal tokens', () => {
    const config = parseConfig(VALID_BASE_ENV);
    expect(config.PORT).toBe(8080);
    expect(config.MAX_ACTIVE_LISTINGS).toBe(5);
    expect(config.AUTH_REQUIRE_CHULA).toBe(false);
    expect(config.REVEAL_REQUIRE_CHULA).toBe(false);
    expect(config.INTERNAL_API_TOKENS).toEqual(['token-current', 'token-previous']);
    expect(config.SESSION_IDLE_DAYS).toBe(14);
    expect(config.SESSION_MAX_DAYS).toBe(30);
  });

  it('prefers API_DATABASE_URL and API_PORT when sharing a local root .env', () => {
    const config = parseConfig({
      ...VALID_BASE_ENV,
      DATABASE_URL: 'postgres://app_owner:owner@127.0.0.1:55432/marketplace',
      API_DATABASE_URL: 'postgres://app_api:api@127.0.0.1:55432/marketplace',
      PORT: '3000',
      API_PORT: '8081',
      AUTH_REQUIRE_CHULA: 'true',
      MAX_ACTIVE_LISTINGS: '12',
    });
    expect(config.DATABASE_URL).toBe('postgres://app_api:api@127.0.0.1:55432/marketplace');
    expect(config.PORT).toBe(8081);
    expect(config.AUTH_REQUIRE_CHULA).toBe(true);
    expect(config.MAX_ACTIVE_LISTINGS).toBe(12);
  });

  it('throws clear errors on missing required vars or out-of-range listing limits', () => {
    expect(() => parseConfig({})).toThrow(/Invalid API configuration/);
    expect(() => parseConfig({ ...VALID_BASE_ENV, MAX_ACTIVE_LISTINGS: '0' })).toThrow(
      /MAX_ACTIVE_LISTINGS/,
    );
    expect(() => parseConfig({ ...VALID_BASE_ENV, MAX_ACTIVE_LISTINGS: '51' })).toThrow(
      /MAX_ACTIVE_LISTINGS/,
    );
    expect(() => parseConfig({ ...VALID_BASE_ENV, INTERNAL_API_TOKENS: ' , ' })).toThrow(
      /INTERNAL_API_TOKENS/,
    );
  });

  it('validates cross-field session window bounds and paired Cloudflare credentials', () => {
    expect(() =>
      parseConfig({ ...VALID_BASE_ENV, SESSION_IDLE_DAYS: '31', SESSION_MAX_DAYS: '30' }),
    ).toThrow(/SESSION_IDLE_DAYS/);

    const equalBounds = parseConfig({
      ...VALID_BASE_ENV,
      SESSION_IDLE_DAYS: '14',
      SESSION_MAX_DAYS: '14',
    });
    expect(equalBounds.SESSION_IDLE_DAYS).toBe(14);
    expect(equalBounds.SESSION_MAX_DAYS).toBe(14);

    expect(() => parseConfig({ ...VALID_BASE_ENV, CF_ZONE_ID: 'zone-only' })).toThrow(
      /CF_API_TOKEN/,
    );
    expect(() => parseConfig({ ...VALID_BASE_ENV, CF_API_TOKEN: 'token-only' })).toThrow(
      /CF_ZONE_ID/,
    );

    const pairedCf = parseConfig({
      ...VALID_BASE_ENV,
      CF_ZONE_ID: 'zone-1',
      CF_API_TOKEN: 'token-1',
    });
    expect(pairedCf.CF_ZONE_ID).toBe('zone-1');
    expect(pairedCf.CF_API_TOKEN).toBe('token-1');
  });
});
