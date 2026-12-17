import { LIMITS } from '@chula-marketplace/shared';
import type { EmailMessage } from './email.adapter.ts';

/**
 * Thai service emails to sellers, as subject, HTML and plain text.
 *
 * The HTML is deliberately simple so it survives email clients: nested tables, inline styles,
 * no external images, fonts, scripts or tracking. Every user-supplied value is escaped. The body
 * never contains an email address, a listing photo or contact details.
 */
export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

export interface RenderEmailOptions {
  /** The web app's origin, for links back to the site. */
  webBaseUrl: string;
}

const COLORS = {
  page: '#FAF7F8',
  surface: '#FFFFFF',
  primary: '#C2255C',
  onPrimary: '#FFFFFF',
  text: '#1E1A1D',
  muted: '#6E6369',
  divider: '#E7DDE2',
  badgeBg: '#FFF1D6',
  badgeText: '#9A5B00',
} as const;

const FONT = "'IBM Plex Sans Thai', 'Noto Sans Thai', Tahoma, Arial, sans-serif";
const BANGKOK_TZ = 'Asia/Bangkok';
const SITE_NAME = 'ตลาดหอ';

const dateTimeFormatter = new Intl.DateTimeFormat('th-TH', {
  timeZone: BANGKOK_TZ,
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

const dateFormatter = new Intl.DateTimeFormat('th-TH', {
  timeZone: BANGKOK_TZ,
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

/** "฿1,500", as the site shows prices. */
export function formatPriceThb(priceThb: number): string {
  return `฿${priceThb.toLocaleString('th-TH')}`;
}

/** "8 ธ.ค. 2569 18:00": Bangkok time, Buddhist year, as the site shows dates with a time. */
export function formatThaiDateTime(date: Date): string {
  return dateTimeFormatter.format(date);
}

/** "8 ธ.ค. 2569": Bangkok date, Buddhist year. */
export function formatThaiDate(date: Date): string {
  return dateFormatter.format(date);
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** A title on one line, for the subject header. */
function oneLine(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

type PointIcon = 'check' | 'remove' | 'info';

interface EmailContent {
  subject: string;
  /** Shown by most clients next to the subject in the inbox list. */
  preheader: string;
  greeting: string;
  intro: string;
  title: string;
  price: string;
  badge: string;
  points: ReadonlyArray<{ icon: PointIcon; text: string }>;
  button: { label: string; url: string };
  termsUrl: string;
}

const FOOTER_LEAD = `อีเมลนี้ส่งอัตโนมัติเพราะคุณมีประกาศบน${SITE_NAME} ไม่ต้องตอบกลับ หากคิดว่าเกิดข้อผิดพลาด ติดต่อผู้ดูแลตามช่องทางใน`;
const FOOTER_LINK = 'ข้อกำหนดการใช้งาน';
const NEXT_HEADING = 'สิ่งที่จะเกิดขึ้นต่อไป';

function greetingFor(name: string | null | undefined): string {
  const trimmed = name?.replace(/\s+/g, ' ').trim();
  return trimmed ? `สวัสดี คุณ${trimmed}` : 'สวัสดี';
}

function contentFor(message: EmailMessage, webBase: string): EmailContent {
  const title = message.title.normalize('NFC');
  const termsUrl = `${webBase}/legal/terms`;
  const greeting = greetingFor(message.recipientName);
  const price = formatPriceThb(message.priceThb);

  switch (message.kind) {
    case 'EXPIRY_REMINDER': {
      const deadline = formatThaiDateTime(message.graceEndsAt);
      const graceDays = Math.round(LIMITS.graceHours / 24);
      const intro = `ประกาศของคุณหมดอายุแล้ว และไม่แสดงต่อผู้ซื้อ ต่ออายุได้อีก ${LIMITS.listingDays} วันภายใน ${graceDays} วันหลังหมดอายุ`;
      return {
        subject: `ประกาศ “${oneLine(title)}” หมดอายุแล้ว ต่ออายุได้ถึง ${deadline}`,
        preheader: intro,
        greeting,
        intro,
        title,
        price,
        badge: `หมดอายุ · รูปจะถูกลบ ${formatThaiDate(message.graceEndsAt)}`,
        points: [
          { icon: 'check', text: `ต่ออายุแล้ว ประกาศจะกลับมาแสดงอีก ${LIMITS.listingDays} วัน` },
          { icon: 'remove', text: `ถ้าไม่ต่ออายุภายใน ${deadline} รูปภาพจะถูกลบถาวร` },
          { icon: 'info', text: 'ขายไปแล้ว? กด “ขายแล้ว” ในประกาศของฉัน' },
        ],
        button: { label: 'ต่ออายุประกาศ', url: message.renewUrl },
        termsUrl,
      };
    }
    case 'LISTING_HIDDEN': {
      const intro =
        'ประกาศของคุณถูกผู้ใช้หลายคนรายงาน ระบบจึงซ่อนไว้ชั่วคราวระหว่างที่ผู้ดูแลตรวจสอบ ผู้ซื้อจะไม่เห็นประกาศนี้จนกว่าการตรวจสอบจะเสร็จ';
      return {
        subject: `ประกาศ “${oneLine(title)}” ถูกซ่อนชั่วคราว`,
        preheader: intro,
        greeting,
        intro,
        title,
        price,
        badge: 'ซ่อนเพื่อรอตรวจสอบ',
        points: [
          { icon: 'check', text: 'ถ้าไม่พบการละเมิด ประกาศจะกลับมาแสดงตามเดิม' },
          { icon: 'remove', text: 'ถ้าพบการละเมิด ประกาศจะถูกลบ และรูปภาพจะถูกลบถาวร' },
          { icon: 'info', text: 'วันหมดอายุยังนับต่อระหว่างตรวจสอบ' },
        ],
        button: { label: 'ดูประกาศของฉัน', url: `${webBase}/me/listings` },
        termsUrl,
      };
    }
  }
}

const ICON_GLYPH: Record<PointIcon, string> = { check: '✓', remove: '×', info: '•' };

function renderHtml(c: EmailContent): string {
  const e = escapeHtml;
  const text = `font-family:${FONT};color:${COLORS.text};`;
  const points = c.points
    .map(
      (p) => `
              <tr>
                <td width="24" valign="top" style="${text}font-size:14px;line-height:20px;font-weight:700;color:${COLORS.primary};padding:0 0 8px 0;">${ICON_GLYPH[p.icon]}</td>
                <td valign="top" style="${text}font-size:14px;line-height:20px;padding:0 0 8px 0;">${e(p.text)}</td>
              </tr>`,
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="th">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${e(c.subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:${COLORS.page};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${COLORS.page};">${e(c.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${COLORS.page};">
  <tr>
    <td align="center" style="padding:24px 16px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
        <tr>
          <td style="padding:0 0 16px 0;">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td width="40" height="40" align="center" valign="middle" style="width:40px;height:40px;background-color:${COLORS.primary};border-radius:11px;font-family:${FONT};font-size:20px;font-weight:700;line-height:40px;color:${COLORS.onPrimary};">ต</td>
                <td style="${text}padding-left:12px;font-size:15px;font-weight:600;">${SITE_NAME}</td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td style="${text}font-size:18px;line-height:28px;font-weight:600;padding:0 0 16px 0;">${e(c.subject)}</td>
        </tr>
        <tr>
          <td style="background-color:${COLORS.surface};border-radius:16px;padding:24px 21px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td style="${text}font-size:15px;line-height:24px;font-weight:600;padding:0 0 8px 0;">${e(c.greeting)}</td>
              </tr>
              <tr>
                <td style="${text}font-size:15px;line-height:24px;padding:0 0 16px 0;">${e(c.intro)}</td>
              </tr>
              <tr>
                <td style="padding:0 0 20px 0;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${COLORS.page};border-radius:12px;">
                    <tr>
                      <td style="padding:12px;">
                        <div style="${text}font-size:14px;line-height:20px;font-weight:600;word-break:break-word;">${e(c.title)}</div>
                        <div style="font-family:${FONT};font-size:16px;line-height:24px;font-weight:700;color:${COLORS.primary};padding:2px 0 4px 0;">${e(c.price)}</div>
                        <span style="display:inline-block;font-family:${FONT};font-size:12px;line-height:16px;font-weight:600;color:${COLORS.badgeText};background-color:${COLORS.badgeBg};border-radius:6px;padding:3px 8px;">${e(c.badge)}</span>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
              <tr>
                <td style="${text}font-size:15px;line-height:24px;font-weight:600;padding:0 0 8px 0;">${NEXT_HEADING}</td>
              </tr>
              <tr>
                <td style="padding:0 0 16px 0;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${points}
                  </table>
                </td>
              </tr>
              <tr>
                <td align="center" style="padding:0 0 24px 0;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                    <tr>
                      <td align="center" style="background-color:${COLORS.primary};border-radius:12px;">
                        <a href="${e(c.button.url)}" target="_blank" style="display:block;padding:13px 16px;font-family:${FONT};font-size:15px;line-height:22px;font-weight:600;color:${COLORS.onPrimary};text-decoration:none;">${e(c.button.label)}</a>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
              <tr>
                <td style="border-top:1px solid ${COLORS.divider};padding:16px 0 0 0;font-family:${FONT};font-size:12px;line-height:18px;color:${COLORS.muted};">${e(FOOTER_LEAD)}<a href="${e(c.termsUrl)}" target="_blank" style="color:${COLORS.muted};text-decoration:underline;">${FOOTER_LINK}</a></td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>
</body>
</html>
`;
}

const TEXT_BULLET: Record<PointIcon, string> = { check: '✓', remove: '×', info: '•' };

function renderText(c: EmailContent): string {
  return [
    c.subject,
    '',
    c.greeting,
    '',
    c.intro,
    '',
    c.title,
    c.price,
    c.badge,
    '',
    NEXT_HEADING,
    ...c.points.map((p) => `${TEXT_BULLET[p.icon]} ${p.text}`),
    '',
    `${c.button.label}: ${c.button.url}`,
    '',
    '--',
    `${FOOTER_LEAD}${FOOTER_LINK}: ${c.termsUrl}`,
    '',
  ].join('\n');
}

export function renderEmail(message: EmailMessage, options: RenderEmailOptions): RenderedEmail {
  const content = contentFor(message, options.webBaseUrl.replace(/\/+$/, ''));
  return { subject: content.subject, html: renderHtml(content), text: renderText(content) };
}
