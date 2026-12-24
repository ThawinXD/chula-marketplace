import { describe, expect, it } from 'vitest';
import { REMOVAL_REASONS } from '@chula-marketplace/shared';
import {
  escapeHtml,
  formatPriceThb,
  formatThaiDateTime,
  renderEmail,
  SELLER_REMOVAL_REASON_LABELS,
} from './email-templates.ts';
import { buildUnsubscribeUrls } from './email-unsubscribe.ts';
import type { EmailMessage } from './email.adapter.ts';

const WEB = 'https://market.example.test/';
const RECIPIENT = 'seller.private@student.chula.ac.th';
// 8 Dec 2026 18:00 in Bangkok (UTC+7).
const GRACE_ENDS = new Date('2026-12-08T11:00:00Z');
const SELLER_ID = '0b9a3c55-0000-4000-8000-0000000000bb';
const SECRET = 's'.repeat(64);
const SETTINGS_URL = 'https://market.example.test/me/notifications?tab=email';

const expiry: EmailMessage = {
  kind: 'EXPIRY_REMINDER',
  to: RECIPIENT,
  recipientName: 'ณัฐ',
  userId: SELLER_ID,
  category: 'expiry',
  itemId: '7b0c8f1e-0000-4000-8000-000000000001',
  title: 'หนังสือแคลคูลัส 1 (Thomas) ฉบับ 14',
  priceThb: 1500,
  graceEndsAt: GRACE_ENDS,
  renewUrl: 'https://market.example.test/me/listings?tab=expired',
};

const hidden: EmailMessage = {
  kind: 'LISTING_HIDDEN',
  to: RECIPIENT,
  recipientName: null,
  userId: SELLER_ID,
  category: 'moderation',
  itemId: '7b0c8f1e-0000-4000-8000-000000000002',
  title: 'โต๊ะพับญี่ปุ่น ขาไม้ สภาพดี',
  priceThb: 180,
};

const welcome: EmailMessage = {
  kind: 'WELCOME',
  to: RECIPIENT,
  recipientName: 'ณัฐ',
  userId: '0b9a3c55-0000-4000-8000-0000000000aa',
  chulaVerified: true,
  maxActiveListings: 7,
  listingDays: 21,
};

const removed: EmailMessage = {
  kind: 'LISTING_REMOVED',
  to: RECIPIENT,
  recipientName: 'ณัฐ',
  userId: SELLER_ID,
  category: 'moderation',
  itemId: '7b0c8f1e-0000-4000-8000-000000000003',
  title: 'พัดลมตั้งพื้น 16 นิ้ว',
  priceThb: 2350,
  removalReason: 'SCAM',
};

const addressCode: EmailMessage = {
  kind: 'ADDRESS_CODE',
  to: RECIPIENT,
  userId: SELLER_ID,
  code: '123456',
  expiresAt: GRACE_ENDS,
};

const hrefsOf = (html: string) => [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1] ?? '');

describe('email templates', () => {
  it('formats prices and Bangkok dates with the Buddhist year, as the site does', () => {
    expect(formatPriceThb(1500)).toBe('฿1,500');
    expect(formatPriceThb(250)).toBe('฿250');
    expect(formatThaiDateTime(GRACE_ENDS)).toBe('8 ธ.ค. 2569 18:00');
  });

  it('renders the expiry reminder in Thai with the deadline, price and renew link', () => {
    const { subject, html, text } = renderEmail(expiry, { webBaseUrl: WEB });
    expect(subject).toBe(
      'ประกาศ “หนังสือแคลคูลัส 1 (Thomas) ฉบับ 14” หมดอายุแล้ว ต่ออายุได้ถึง 8 ธ.ค. 2569 18:00',
    );
    for (const body of [html, text]) {
      expect(body).toContain('สวัสดี คุณณัฐ');
      expect(body).toContain('ประกาศของคุณหมดอายุแล้ว และไม่แสดงต่อผู้ซื้อ ต่ออายุได้อีก 14 วันภายใน 3 วันหลังหมดอายุ');
      expect(body).toContain('฿1,500');
      expect(body).toContain('หมดอายุ · รูปจะถูกลบ 8 ธ.ค. 2569');
      expect(body).toContain('ถ้าไม่ต่ออายุภายใน 8 ธ.ค. 2569 18:00 รูปภาพจะถูกลบถาวร');
      expect(body).toContain('ต่ออายุประกาศ');
      expect(body).toContain('อีเมลนี้ส่งอัตโนมัติเพราะคุณมีประกาศบนตลาดหอ');
    }
    expect(html).toContain('href="https://market.example.test/me/listings?tab=expired"');
    expect(text).toContain('ต่ออายุประกาศ: https://market.example.test/me/listings?tab=expired');
    expect(html).toContain('href="https://market.example.test/legal/terms"');
    expect(text).toContain('https://market.example.test/legal/terms');
  });

  it('renders the hidden-listing email with a link to my listings and no name when there is none', () => {
    const { subject, html, text } = renderEmail(hidden, { webBaseUrl: WEB });
    expect(subject).toBe('ประกาศ “โต๊ะพับญี่ปุ่น ขาไม้ สภาพดี” ถูกซ่อนชั่วคราว');
    for (const body of [html, text]) {
      expect(body).toContain('ประกาศของคุณถูกผู้ใช้หลายคนรายงาน');
      expect(body).toContain('ซ่อนเพื่อรอตรวจสอบ');
      expect(body).toContain('฿180');
      expect(body).toContain('วันหมดอายุยังนับต่อระหว่างตรวจสอบ');
      expect(body).toContain('ดูประกาศของฉัน');
      expect(body).not.toContain('คุณnull');
    }
    expect(text).toMatch(/^สวัสดี$/m);
    expect(html).toContain('href="https://market.example.test/me/listings"');
    expect(text).toContain('ดูประกาศของฉัน: https://market.example.test/me/listings');
  });

  it('escapes user text so a title can never inject markup', () => {
    const evil: EmailMessage = {
      ...hidden,
      title: '<script>alert("x")</script> & <img src=x onerror=1>',
      recipientName: '<b>Mallory</b>',
    };
    const { html, text } = renderEmail(evil, { webBaseUrl: WEB });
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<b>Mallory');
    expect(html).toContain('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &lt;img src=x onerror=1&gt;');
    expect(html).toContain('สวัสดี คุณ&lt;b&gt;Mallory&lt;/b&gt;');
    // Plain text needs no escaping: the title appears as typed.
    expect(text).toContain('<script>alert("x")</script>');
    expect(escapeHtml(`'"&<>`)).toBe('&#39;&quot;&amp;&lt;&gt;');
  });

  it('keeps a multi-line title on one line in the subject', () => {
    const { subject } = renderEmail({ ...hidden, title: 'โต๊ะ\r\nพับ' }, { webBaseUrl: WEB });
    expect(subject).toBe('ประกาศ “โต๊ะ พับ” ถูกซ่อนชั่วคราว');
  });

  it('renders the welcome email with the quota, listing length and links from its inputs', () => {
    const { subject, html, text } = renderEmail(welcome, { webBaseUrl: WEB });
    expect(subject).toBe('ยินดีต้อนรับสู่ตลาดหอ');
    expect(html).toContain('<title>ยินดีต้อนรับสู่ตลาดหอ</title>');
    for (const body of [html, text]) {
      expect(body).toContain('สวัสดี คุณณัฐ');
      expect(body).toContain(
        'บัญชีของคุณพร้อมใช้งานแล้ว ตลาดหอเป็นที่ซื้อขายของมือสองระหว่างนิสิตหอพักจุฬาฯ ลงประกาศได้ฟรี และนัดรับของกันเองในหอ',
      );
      expect(body).toContain('บัญชีของคุณได้รับป้าย “นิสิตจุฬาฯ ยืนยันแล้ว”');
      expect(body).toContain('เริ่มต้นใช้งาน');
      expect(body).toContain('ลงขายได้พร้อมกันสูงสุด 7 ประกาศ แต่ละประกาศแสดง 21 วัน');
      expect(body).toContain('ช่องทางติดต่อของคุณแสดงเฉพาะผู้ที่เข้าสู่ระบบแล้ว');
      expect(body).toContain('เราไม่รับชำระเงิน ดูของจริงก่อนโอนทุกครั้ง');
      expect(body).toContain('ลงขายชิ้นแรก');
      expect(body).toContain('ดูประกาศล่าสุด');
      expect(body).toContain('ถ้าคุณไม่ได้เข้าสู่ระบบตลาดหอเอง ให้ตรวจสอบความปลอดภัยของบัญชี Google ของคุณ');
      expect(body).toContain('อีเมลนี้ส่งครั้งเดียวเมื่อสร้างบัญชีตลาดหอ ไม่ต้องตอบกลับ');
      expect(body).toContain('ข้อกำหนดการใช้งาน');
      expect(body).toContain('ประกาศความเป็นส่วนตัว');
      // A welcome is not about a listing: no card, no "what happens next".
      expect(body).not.toContain('สิ่งที่จะเกิดขึ้นต่อไป');
      expect(body).not.toContain('฿');
    }
    expect(hrefsOf(html)).toEqual([
      'https://market.example.test/sell',
      'https://market.example.test/',
      'https://market.example.test/legal/terms',
      'https://market.example.test/legal/privacy',
      SETTINGS_URL,
    ]);
    expect(text).toContain('ลงขายชิ้นแรก: https://market.example.test/sell');
    expect(text).toContain('ดูประกาศล่าสุด: https://market.example.test/\n');
    expect(text).toContain('ข้อกำหนดการใช้งาน: https://market.example.test/legal/terms');
    expect(text).toContain('ประกาศความเป็นส่วนตัว: https://market.example.test/legal/privacy');
  });

  it('shows the verified-student callout only to verified accounts, and greets without a name', () => {
    const { html, text } = renderEmail(
      { ...welcome, chulaVerified: false, recipientName: null },
      { webBaseUrl: WEB },
    );
    for (const body of [html, text]) {
      expect(body).not.toContain('นิสิตจุฬาฯ ยืนยันแล้ว');
      expect(body).not.toContain('คุณnull');
    }
    expect(text).toMatch(/^สวัสดี$/m);
    expect(html).not.toContain('#FDEBF1');
    expect(renderEmail(welcome, { webBaseUrl: WEB }).html).toContain('#FDEBF1');
  });

  it('renders the listing-removed email with the seller-facing reason and the ended tab', () => {
    const { subject, html, text } = renderEmail(removed, { webBaseUrl: WEB });
    expect(subject).toBe('ประกาศของคุณถูกลบโดยผู้ดูแล');
    for (const body of [html, text]) {
      expect(body).toContain('สวัสดี คุณณัฐ');
      expect(body).toContain(
        'ผู้ดูแลตรวจสอบแล้วพบว่าประกาศนี้ไม่เป็นไปตามข้อกำหนดการใช้งาน จึงลบออกจากตลาดหอ',
      );
      expect(body).toContain('พัดลมตั้งพื้น 16 นิ้ว');
      expect(body).toContain('฿2,350');
      expect(body).toContain('เหตุผล: สงสัยว่าหลอกลวง');
      expect(body).toContain('สิ่งที่จะเกิดขึ้นต่อไป');
      expect(body).toContain('ประกาศนี้ไม่แสดงต่อผู้อื่นแล้ว');
      expect(body).toContain('ลงประกาศใหม่ได้ หากเป็นไปตามข้อกำหนดการใช้งาน');
      expect(body).toContain('ถ้าคิดว่าเป็นความผิดพลาด ติดต่อเราได้ตามช่องทางในหน้าข้อกำหนดการใช้งาน');
      expect(body).toContain('ดูประกาศของฉัน');
      expect(body).toContain('อีเมลนี้ส่งอัตโนมัติเพราะคุณมีประกาศบนตลาดหอ ไม่ต้องตอบกลับ');
    }
    // The footer has no terms link: its "contact us" line would repeat the third point. Without
    // signed links it only points to the email settings.
    expect(hrefsOf(html)).toEqual([
      'https://market.example.test/legal/terms',
      'https://market.example.test/me/listings?tab=ended',
      SETTINGS_URL,
    ]);
    expect(html).toMatch(/<a href="https:\/\/market\.example\.test\/legal\/terms"[^>]*>ถ้าคิดว่าเป็นความผิดพลาด/);
    expect(text).toContain(
      '• ถ้าคิดว่าเป็นความผิดพลาด ติดต่อเราได้ตามช่องทางในหน้าข้อกำหนดการใช้งาน: https://market.example.test/legal/terms',
    );
    expect(text).toContain('ดูประกาศของฉัน: https://market.example.test/me/listings?tab=ended');
  });

  it('labels every removal reason as My listings shows it to the seller', () => {
    expect(Object.keys(SELLER_REMOVAL_REASON_LABELS).sort()).toEqual([...REMOVAL_REASONS].sort());
    expect(SELLER_REMOVAL_REASON_LABELS).toEqual({
      SCAM: 'สงสัยว่าหลอกลวง',
      PROHIBITED_ITEM: 'สินค้าต้องห้าม',
      FAKE_CONTACT: 'ช่องทางติดต่อไม่ถูกต้อง',
      SPAM: 'สแปมหรือลงซ้ำ',
      OTHER: 'ผิดข้อกำหนดการใช้งาน',
      LEGAL_TAKEDOWN: 'ถูกลบตามคำขอลบเนื้อหา',
      SELLER_BANNED: 'ถูกลบเนื่องจากบัญชีถูกระงับ',
    });
    const { text } = renderEmail({ ...removed, removalReason: 'LEGAL_TAKEDOWN' }, { webBaseUrl: WEB });
    expect(text).toContain('เหตุผล: ถูกลบตามคำขอลบเนื้อหา');
  });

  it('escapes the name and title in the new emails', () => {
    const evil = '<img src=x onerror=1> & "q"';
    for (const message of [
      { ...welcome, recipientName: evil },
      { ...removed, recipientName: evil, title: evil },
    ] as EmailMessage[]) {
      const { html } = renderEmail(message, { webBaseUrl: WEB });
      expect(html).not.toContain('<img');
      expect(html).toContain('&lt;img src=x onerror=1&gt; &amp; &quot;q&quot;');
    }
  });

  it('never puts the recipient address, images or remote resources in the new emails', () => {
    for (const message of [welcome, removed]) {
      const { subject, html, text } = renderEmail(message, { webBaseUrl: WEB });
      for (const part of [subject, html, text]) {
        expect(part).not.toContain(RECIPIENT);
        expect(part).not.toMatch(/@/);
      }
      expect(html).not.toMatch(/<img|<script|<link|<iframe|url\(/i);
      for (const href of hrefsOf(html)) expect(href.startsWith('https://market.example.test/')).toBe(true);
    }
  });

  it('never puts the recipient address, images or remote resources in the body', () => {
    for (const message of [expiry, hidden]) {
      const { subject, html, text } = renderEmail(message, { webBaseUrl: WEB });
      for (const part of [subject, html, text]) {
        expect(part).not.toContain(RECIPIENT);
        expect(part).not.toMatch(/@/);
      }
      expect(html).not.toMatch(/<img|<script|<link|<iframe|url\(/i);
      // The only links are the call to action, the terms page and the email settings, all on the site.
      const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1] ?? '');
      expect(hrefs.length).toBe(3);
      for (const href of hrefs) expect(href.startsWith('https://market.example.test/')).toBe(true);
    }
  });

  describe('unsubscribe footer', () => {
    const linksFor = (m: EmailMessage & { userId: string }, category: 'expiry' | 'moderation') =>
      buildUnsubscribeUrls(WEB, SECRET, m.userId, category);

    it.each([
      ['expiry reminder', expiry, 'expiry'],
      ['hidden listing', hidden, 'moderation'],
      ['removed listing', removed, 'moderation'],
    ] as const)('links the %s to its own category and to the email settings', (_name, message, category) => {
      const unsubscribe = linksFor(message, category);
      const { html, text } = renderEmail(message, { webBaseUrl: WEB, unsubscribe });
      const hrefs = hrefsOf(html);
      expect(hrefs.slice(-2)).toEqual([unsubscribe.pageUrl.replace(/&/g, '&amp;'), SETTINGS_URL]);
      expect(html).toContain(
        `ไม่อยากได้รับอีเมลแบบนี้? <a href="${unsubscribe.pageUrl.replace(/&/g, '&amp;')}"`,
      );
      expect(html).toContain('>หยุดรับอีเมลประเภทนี้</a> หรือตั้งค่าที่ <a');
      expect(html).toContain('>บัญชี › การแจ้งเตือน</a>');
      expect(text).toContain(
        `ไม่อยากได้รับอีเมลแบบนี้? หยุดรับอีเมลประเภทนี้: ${unsubscribe.pageUrl} หรือตั้งค่าที่ บัญชี › การแจ้งเตือน: ${SETTINGS_URL}`,
      );
      // The one-click URL is for the List-Unsubscribe header only.
      expect(html).not.toContain('/api/email/unsubscribe');
      expect(text).not.toContain('/api/email/unsubscribe');
    });

    it('builds encoded page and one-click URLs carrying the user, category and token', () => {
      const { pageUrl, oneClickUrl } = buildUnsubscribeUrls(WEB, SECRET, SELLER_ID, 'expiry');
      const page = new URL(pageUrl);
      expect(page.origin + page.pathname).toBe('https://market.example.test/email/unsubscribe');
      expect(page.searchParams.get('u')).toBe(SELLER_ID);
      expect(page.searchParams.get('c')).toBe('expiry');
      expect(page.searchParams.get('t')).toMatch(/^[A-Za-z0-9_-]{43}$/);
      const oneClick = new URL(oneClickUrl);
      expect(oneClick.origin + oneClick.pathname).toBe('https://market.example.test/api/email/unsubscribe');
      expect(oneClick.search).toBe(page.search);
      // Every value is URL-encoded, whatever it holds.
      const odd = buildUnsubscribeUrls(WEB, SECRET, 'a&b=c d', 'expiry').pageUrl;
      expect(odd).toContain('u=a%26b%3Dc+d&c=expiry&t=');
      expect(new URL(odd).searchParams.get('u')).toBe('a&b=c d');
    });

    it('gives the welcome email the settings link only, even when links are passed', () => {
      const unsubscribe = buildUnsubscribeUrls(WEB, SECRET, welcome.userId, 'expiry');
      const { html, text } = renderEmail(welcome, { webBaseUrl: WEB, unsubscribe });
      expect(hrefsOf(html).at(-1)).toBe(SETTINGS_URL);
      expect(html).toContain('</a> ตั้งค่าอีเมลได้ที่ <a href="https://market.example.test/me/notifications?tab=email"');
      expect(text).toContain(`ตั้งค่าอีเมลได้ที่ บัญชี › การแจ้งเตือน: ${SETTINGS_URL}`);
      for (const body of [html, text]) {
        expect(body).not.toContain('หยุดรับอีเมลประเภทนี้');
        expect(body).not.toContain('ไม่อยากได้รับอีเมลแบบนี้');
        expect(body).not.toContain('/email/unsubscribe');
      }
    });

    it('points to the email settings when no signed link is available', () => {
      const { html, text } = renderEmail(expiry, { webBaseUrl: WEB });
      expect(text).toContain(`ไม่อยากได้รับอีเมลแบบนี้? ตั้งค่าได้ที่ บัญชี › การแจ้งเตือน: ${SETTINGS_URL}`);
      expect(html).not.toContain('หยุดรับอีเมลประเภทนี้');
    });
  });

  it('renders the address verification code email without name, recipient address or unsubscribe link', () => {
    const unsubscribe = buildUnsubscribeUrls(WEB, SECRET, addressCode.userId, 'expiry');
    const { subject, html, text } = renderEmail(addressCode, { webBaseUrl: WEB, unsubscribe });
    expect(subject).toBe('123456 คือรหัสยืนยันอีเมลของตลาดหอ');
    expect(text).toMatch(/^สวัสดี$/m);
    expect(html).toContain('>สวัสดี</td>');
    expect(text).toMatch(/^123456$/m);

    for (const body of [html, text]) {
      expect(body).toContain('สวัสดี');
      expect(body).not.toContain('สวัสดี คุณ');
      expect(body).toContain(
        'มีผู้ขอใช้อีเมลนี้รับการแจ้งเตือนจากตลาดหอ กรอกรหัสนี้ที่หน้า บัญชี › การแจ้งเตือน เพื่อยืนยัน',
      );
      expect(body).toContain('123456');
      expect(body).toContain('ข้อควรรู้');
      expect(body).toContain('รหัสใช้ได้ถึง 8 ธ.ค. 2569 18:00');
      expect(body).toContain('อย่าบอกรหัสนี้กับใคร');
      expect(body).toContain('ถ้าคุณไม่ได้ขอ ไม่ต้องทำอะไร อีเมลนี้จะไม่ถูกนำไปใช้');
      expect(body).toContain('กรอกรหัสยืนยัน');
      expect(body).toContain('อีเมลนี้ส่งอัตโนมัติเพราะมีผู้ขอยืนยันอีเมลนี้บนตลาดหอ ไม่ต้องตอบกลับ');
      expect(body).not.toContain('หยุดรับอีเมลประเภทนี้');
      expect(body).not.toContain('/email/unsubscribe');
    }

    for (const part of [subject, html, text]) {
      expect(part).not.toContain(RECIPIENT);
      expect(part).not.toMatch(/@/);
    }
    expect(html).not.toMatch(/<img|<script|<link|<iframe|url\(/i);
    expect(hrefsOf(html)).toEqual([SETTINGS_URL]);
    expect(text).toContain(`กรอกรหัสยืนยัน: ${SETTINGS_URL}`);
  });
});
