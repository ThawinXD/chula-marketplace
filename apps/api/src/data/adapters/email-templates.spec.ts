import { describe, expect, it } from 'vitest';
import { escapeHtml, formatPriceThb, formatThaiDateTime, renderEmail } from './email-templates.ts';
import type { EmailMessage } from './email.adapter.ts';

const WEB = 'https://market.example.test/';
const RECIPIENT = 'seller.private@student.chula.ac.th';
// 8 Dec 2026 18:00 in Bangkok (UTC+7).
const GRACE_ENDS = new Date('2026-12-08T11:00:00Z');

const expiry: EmailMessage = {
  kind: 'EXPIRY_REMINDER',
  to: RECIPIENT,
  recipientName: 'ณัฐ',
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
  itemId: '7b0c8f1e-0000-4000-8000-000000000002',
  title: 'โต๊ะพับญี่ปุ่น ขาไม้ สภาพดี',
  priceThb: 180,
};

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

  it('never puts the recipient address, images or remote resources in the body', () => {
    for (const message of [expiry, hidden]) {
      const { subject, html, text } = renderEmail(message, { webBaseUrl: WEB });
      for (const part of [subject, html, text]) {
        expect(part).not.toContain(RECIPIENT);
        expect(part).not.toMatch(/@/);
      }
      expect(html).not.toMatch(/<img|<script|<link|<iframe|url\(/i);
      // The only links are the call to action and the terms page, both on the site.
      const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1] ?? '');
      expect(hrefs.length).toBe(2);
      for (const href of hrefs) expect(href.startsWith('https://market.example.test/')).toBe(true);
    }
  });
});
