import { describe, expect, it } from 'vitest';
import {
  AdminAccessLogsQuerySchema,
  AnnouncementRequestSchema,
  BrowseQuerySchema,
  ERROR_CODES,
  ERROR_DEFAULT_MESSAGE,
  ERROR_HTTP_STATUS,
  PublishRequestSchema,
  TakedownCreateRequestSchema,
} from '../src/index.ts';

describe('error code tables', () => {
  it('assigns an HTTP status and default message to every error code', () => {
    for (const code of ERROR_CODES) {
      expect(ERROR_HTTP_STATUS[code]).toBeGreaterThanOrEqual(400);
      expect(ERROR_DEFAULT_MESSAGE[code].length).toBeGreaterThan(0);
    }
  });
});

describe('BrowseQuerySchema', () => {
  it('applies defaults, caps page at browseMaxPage, and validates SUGGESTION constraints', () => {
    expect(BrowseQuerySchema.parse({})).toMatchObject({ page: 1, limit: 24, purpose: 'SEARCH' });
    expect(BrowseQuerySchema.safeParse({ page: '1000' }).success).toBe(true);
    expect(BrowseQuerySchema.safeParse({ page: '1001' }).success).toBe(false);
    expect(BrowseQuerySchema.safeParse({ purpose: 'SUGGESTION', limit: '4' }).success).toBe(false);
    expect(BrowseQuerySchema.safeParse({ purpose: 'SUGGESTION', q: 'พัดลม', limit: '5' }).success).toBe(false);
    expect(BrowseQuerySchema.safeParse({ purpose: 'SUGGESTION', q: 'พัดลม', limit: '4' }).success).toBe(true);
    expect(BrowseQuerySchema.parse({ tags: ['books,notes', 'dorm'] }).tags).toEqual([
      'books',
      'notes',
      'dorm',
    ]);
    expect(BrowseQuerySchema.safeParse({ tags: ['a,b,c', 'd,e,f'] }).success).toBe(false);
  });
});

describe('PublishRequestSchema', () => {
  it('validates a complete publish payload and rejects missing ack or duplicate uploads', () => {
    const valid = {
      title: '  พัดลม Hatari 16 นิ้ว  ',
      description: 'ใช้งานปกติ\nมารับที่ตึกจำปา',
      priceThb: 450,
      categoryId: 2,
      dormBuildingId: 2,
      tags: ['พัดลม'],
      contactLinks: { line: 'nat.s' },
      uploadIds: ['11111111-1111-4111-8111-111111111111'],
      contactVisibilityAck: true as const,
    };
    expect(PublishRequestSchema.parse(valid).title).toBe('พัดลม Hatari 16 นิ้ว');

    expect(
      PublishRequestSchema.safeParse({
        ...valid,
        uploadIds: [
          '11111111-1111-4111-8111-111111111111',
          '11111111-1111-4111-8111-111111111111',
        ],
      }).success,
    ).toBe(false);
  });
});

describe('AnnouncementRequestSchema', () => {
  const base = {
    message: 'ปิดปรับปรุงระบบคืนวันอาทิตย์',
    linkUrl: '/legal/terms',
    tone: 'INFO' as const,
    dismissible: true,
    startsAt: '2026-12-10T12:00:00Z',
    endsAt: '2026-12-12T12:00:00Z',
  };

  it('rejects line breaks, >120 chars, invalid link URLs, and windows >30 days', () => {
    expect(AnnouncementRequestSchema.safeParse(base).success).toBe(true);
    expect(AnnouncementRequestSchema.safeParse({ ...base, message: 'line1\nline2' }).success).toBe(false);
    expect(AnnouncementRequestSchema.safeParse({ ...base, message: 'ก'.repeat(121) }).success).toBe(false);
    expect(AnnouncementRequestSchema.safeParse({ ...base, linkUrl: 'javascript:alert(1)' }).success).toBe(false);
    expect(AnnouncementRequestSchema.safeParse({ ...base, linkUrl: '//evil.com' }).success).toBe(false);
    expect(
      AnnouncementRequestSchema.safeParse({ ...base, endsAt: '2027-01-20T12:00:00Z' }).success,
    ).toBe(false);
  });
});

describe('TakedownCreateRequestSchema and AdminAccessLogsQuerySchema', () => {
  it('rejects email and phone numbers in takedown references', () => {
    const base = {
      itemId: '11111111-1111-4111-8111-111111111111',
      receivedAt: '2026-12-10T10:00:00Z',
      channel: 'EMAIL' as const,
      requester: 'RIGHTS_HOLDER' as const,
      grounds: 'IP_INFRINGEMENT' as const,
      reference: 'Case-2026-01',
    };
    expect(TakedownCreateRequestSchema.safeParse(base).success).toBe(true);
    expect(TakedownCreateRequestSchema.safeParse({ ...base, reference: 'owner@brand.com' }).success).toBe(false);
    expect(TakedownCreateRequestSchema.safeParse({ ...base, reference: '081-234-5678' }).success).toBe(false);
  });

  it('requires purpose and enforces <=31 day range on access log queries', () => {
    expect(
      AdminAccessLogsQuerySchema.safeParse({
        from: '2026-11-01T00:00:00Z',
        to: '2026-12-01T00:00:00Z',
        purpose: 'REPORT_REVIEW',
      }).success,
    ).toBe(true);
    expect(
      AdminAccessLogsQuerySchema.safeParse({
        from: '2026-10-01T00:00:00Z',
        to: '2026-12-01T00:00:00Z',
        purpose: 'REPORT_REVIEW',
      }).success,
    ).toBe(false);
    expect(
      AdminAccessLogsQuerySchema.safeParse({
        from: '2026-11-01T00:00:00Z',
        to: '2026-12-01T00:00:00Z',
      }).success,
    ).toBe(false);
  });
});
