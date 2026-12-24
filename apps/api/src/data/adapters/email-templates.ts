import { LIMITS, type RemovalReason } from '@chula-marketplace/shared';
import type { UnsubscribeUrls } from './email-unsubscribe.ts';
import type { EmailMessage } from './email.adapter.ts';

/**
 * Thai service emails to users and sellers, as subject, HTML and plain text.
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
  /**
   * The signed unsubscribe links for an email that has them (not the welcome email). Without them
   * the footer only points to the email settings.
   */
  unsubscribe?: UnsubscribeUrls | null;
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
  calloutBg: '#FDEBF1',
  calloutText: '#9C1D4A',
  codeBg: '#FCE8EF',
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

interface Link {
  label: string;
  url: string;
}

/** Footer text: plain runs and links, in order. */
type FooterPart = string | Link;

interface EmailContent {
  subject: string;
  /** Shown by most clients next to the subject in the inbox list. */
  preheader: string;
  greeting: string;
  intro: string;
  /** The listing the email is about, with a status badge. */
  card?: { title: string; price: string; badge: string };
  /** A highlighted line under the intro. */
  callout?: string;
  /** A 6-digit verification code displayed prominently under the intro. */
  code?: string;
  listHeading: string;
  /** A point with a URL is a link to it. */
  points: ReadonlyArray<{ icon: PointIcon; text: string; url?: string }>;
  button: Link;
  /** A text link under the button. */
  secondaryLink?: Link;
  /** Small print above the footer. */
  note?: string;
  footer: ReadonlyArray<FooterPart>;
  /** A second footer line: how to stop this kind of email. */
  footerNote?: ReadonlyArray<FooterPart>;
}

const FOOTER_LEAD = `อีเมลนี้ส่งอัตโนมัติเพราะคุณมีประกาศบน${SITE_NAME} ไม่ต้องตอบกลับ หากคิดว่าเกิดข้อผิดพลาด ติดต่อผู้ดูแลตามช่องทางใน`;
const TERMS_LABEL = 'ข้อกำหนดการใช้งาน';
const PRIVACY_LABEL = 'ประกาศความเป็นส่วนตัว';
const NEXT_HEADING = 'สิ่งที่จะเกิดขึ้นต่อไป';
const WELCOME_FOOTER_LEAD = `อีเมลนี้ส่งครั้งเดียวเมื่อสร้างบัญชี${SITE_NAME} ไม่ต้องตอบกลับ `;
/** The removed-listing footer drops the "contact the admin" line, which its third point already says. */
const REMOVED_FOOTER_LEAD = `อีเมลนี้ส่งอัตโนมัติเพราะคุณมีประกาศบน${SITE_NAME} ไม่ต้องตอบกลับ`;
/** Where the user turns optional emails on and off in the web app. */
const EMAIL_SETTINGS_LABEL = 'บัญชี › การแจ้งเตือน';
const UNSUBSCRIBE_LEAD = 'ไม่อยากได้รับอีเมลแบบนี้? ';
const UNSUBSCRIBE_LABEL = 'หยุดรับอีเมลประเภทนี้';

/**
 * Why an admin removed a listing, in the words the seller sees next to it in "My listings"
 * (the web app's removal-reason labels, without their "removed by an admin" prefix).
 */
export const SELLER_REMOVAL_REASON_LABELS: Readonly<Record<RemovalReason, string>> = {
  SCAM: 'สงสัยว่าหลอกลวง',
  PROHIBITED_ITEM: 'สินค้าต้องห้าม',
  FAKE_CONTACT: 'ช่องทางติดต่อไม่ถูกต้อง',
  SPAM: 'สแปมหรือลงซ้ำ',
  OTHER: 'ผิดข้อกำหนดการใช้งาน',
  LEGAL_TAKEDOWN: 'ถูกลบตามคำขอลบเนื้อหา',
  SELLER_BANNED: 'ถูกลบเนื่องจากบัญชีถูกระงับ',
};

function greetingFor(name: string | null | undefined): string {
  const trimmed = name?.replace(/\s+/g, ' ').trim();
  return trimmed ? `สวัสดี คุณ${trimmed}` : 'สวัสดี';
}

function contentFor(
  message: EmailMessage,
  webBase: string,
  unsubscribe: UnsubscribeUrls | null,
): EmailContent {
  if (message.kind === 'ADDRESS_CODE') {
    const intro =
      'มีผู้ขอใช้อีเมลนี้รับการแจ้งเตือนจากตลาดหอ กรอกรหัสนี้ที่หน้า บัญชี › การแจ้งเตือน เพื่อยืนยัน';
    return {
      subject: `${message.code} คือรหัสยืนยันอีเมลของ${SITE_NAME}`,
      preheader: intro,
      greeting: 'สวัสดี',
      intro,
      code: message.code,
      listHeading: 'ข้อควรรู้',
      points: [
        { icon: 'info', text: `รหัสใช้ได้ถึง ${formatThaiDateTime(message.expiresAt)}` },
        { icon: 'info', text: 'อย่าบอกรหัสนี้กับใคร' },
        { icon: 'info', text: 'ถ้าคุณไม่ได้ขอ ไม่ต้องทำอะไร อีเมลนี้จะไม่ถูกนำไปใช้' },
      ],
      button: { label: 'กรอกรหัสยืนยัน', url: `${webBase}/me/notifications?tab=email` },
      footer: ['อีเมลนี้ส่งอัตโนมัติเพราะมีผู้ขอยืนยันอีเมลนี้บนตลาดหอ ไม่ต้องตอบกลับ'],
    };
  }

  const termsUrl = `${webBase}/legal/terms`;
  const settingsLink: Link = { label: EMAIL_SETTINGS_LABEL, url: `${webBase}/me/notifications?tab=email` };
  const greeting = greetingFor(message.recipientName);
  const sellerFooter: FooterPart[] = [FOOTER_LEAD, { label: TERMS_LABEL, url: termsUrl }];
  const footerNote: FooterPart[] = unsubscribe
    ? [UNSUBSCRIBE_LEAD, { label: UNSUBSCRIBE_LABEL, url: unsubscribe.pageUrl }, ' หรือตั้งค่าที่ ', settingsLink]
    : [UNSUBSCRIBE_LEAD, 'ตั้งค่าได้ที่ ', settingsLink];

  if (message.kind === 'WELCOME') {
    const intro = `บัญชีของคุณพร้อมใช้งานแล้ว ${SITE_NAME}เป็นที่ซื้อขายของมือสองระหว่างนิสิตหอพักจุฬาฯ ลงประกาศได้ฟรี และนัดรับของกันเองในหอ`;
    return {
      subject: `ยินดีต้อนรับสู่${SITE_NAME}`,
      preheader: intro,
      greeting,
      intro,
      ...(message.chulaVerified ? { callout: 'บัญชีของคุณได้รับป้าย “นิสิตจุฬาฯ ยืนยันแล้ว”' } : {}),
      listHeading: 'เริ่มต้นใช้งาน',
      points: [
        {
          icon: 'check',
          text: `ลงขายได้พร้อมกันสูงสุด ${message.maxActiveListings} ประกาศ แต่ละประกาศแสดง ${message.listingDays} วัน`,
        },
        { icon: 'info', text: 'ช่องทางติดต่อของคุณแสดงเฉพาะผู้ที่เข้าสู่ระบบแล้ว' },
        { icon: 'info', text: 'เราไม่รับชำระเงิน ดูของจริงก่อนโอนทุกครั้ง' },
      ],
      button: { label: 'ลงขายชิ้นแรก', url: `${webBase}/sell` },
      secondaryLink: { label: 'ดูประกาศล่าสุด', url: `${webBase}/` },
      note: `ถ้าคุณไม่ได้เข้าสู่ระบบ${SITE_NAME}เอง ให้ตรวจสอบความปลอดภัยของบัญชี Google ของคุณ`,
      footer: [
        WELCOME_FOOTER_LEAD,
        { label: TERMS_LABEL, url: termsUrl },
        ' · ',
        { label: PRIVACY_LABEL, url: `${webBase}/legal/privacy` },
        ' ตั้งค่าอีเมลได้ที่ ',
        settingsLink,
      ],
    };
  }

  const title = message.title.normalize('NFC');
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
        card: { title, price, badge: `หมดอายุ · รูปจะถูกลบ ${formatThaiDate(message.graceEndsAt)}` },
        listHeading: NEXT_HEADING,
        points: [
          { icon: 'check', text: `ต่ออายุแล้ว ประกาศจะกลับมาแสดงอีก ${LIMITS.listingDays} วัน` },
          { icon: 'remove', text: `ถ้าไม่ต่ออายุภายใน ${deadline} รูปภาพจะถูกลบถาวร` },
          { icon: 'info', text: 'ขายไปแล้ว? กด “ขายแล้ว” ในประกาศของฉัน' },
        ],
        button: { label: 'ต่ออายุประกาศ', url: message.renewUrl },
        footer: sellerFooter,
        footerNote,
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
        card: { title, price, badge: 'ซ่อนเพื่อรอตรวจสอบ' },
        listHeading: NEXT_HEADING,
        points: [
          { icon: 'check', text: 'ถ้าไม่พบการละเมิด ประกาศจะกลับมาแสดงตามเดิม' },
          { icon: 'remove', text: 'ถ้าพบการละเมิด ประกาศจะถูกลบ และรูปภาพจะถูกลบถาวร' },
          { icon: 'info', text: 'วันหมดอายุยังนับต่อระหว่างตรวจสอบ' },
        ],
        button: { label: 'ดูประกาศของฉัน', url: `${webBase}/me/listings` },
        footer: sellerFooter,
        footerNote,
      };
    }
    case 'LISTING_REMOVED': {
      const intro = `ผู้ดูแลตรวจสอบแล้วพบว่าประกาศนี้ไม่เป็นไปตามข้อกำหนดการใช้งาน จึงลบออกจาก${SITE_NAME}`;
      return {
        subject: 'ประกาศของคุณถูกลบโดยผู้ดูแล',
        preheader: intro,
        greeting,
        intro,
        card: { title, price, badge: `เหตุผล: ${SELLER_REMOVAL_REASON_LABELS[message.removalReason]}` },
        listHeading: NEXT_HEADING,
        points: [
          { icon: 'remove', text: 'ประกาศนี้ไม่แสดงต่อผู้อื่นแล้ว' },
          { icon: 'check', text: 'ลงประกาศใหม่ได้ หากเป็นไปตามข้อกำหนดการใช้งาน' },
          {
            icon: 'info',
            text: 'ถ้าคิดว่าเป็นความผิดพลาด ติดต่อเราได้ตามช่องทางในหน้าข้อกำหนดการใช้งาน',
            url: termsUrl,
          },
        ],
        button: { label: 'ดูประกาศของฉัน', url: `${webBase}/me/listings?tab=ended` },
        footer: [REMOVED_FOOTER_LEAD],
        footerNote,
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
                <td valign="top" style="${text}font-size:14px;line-height:20px;padding:0 0 8px 0;">${
                  p.url
                    ? `<a href="${e(p.url)}" target="_blank" style="color:${COLORS.text};text-decoration:underline;">${e(p.text)}</a>`
                    : e(p.text)
                }</td>
              </tr>`,
    )
    .join('');
  const card = c.card
    ? `
              <tr>
                <td style="padding:0 0 20px 0;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${COLORS.page};border-radius:12px;">
                    <tr>
                      <td style="padding:12px;">
                        <div style="${text}font-size:14px;line-height:20px;font-weight:600;word-break:break-word;">${e(c.card.title)}</div>
                        <div style="font-family:${FONT};font-size:16px;line-height:24px;font-weight:700;color:${COLORS.primary};padding:2px 0 4px 0;">${e(c.card.price)}</div>
                        <span style="display:inline-block;font-family:${FONT};font-size:12px;line-height:16px;font-weight:600;color:${COLORS.badgeText};background-color:${COLORS.badgeBg};border-radius:6px;padding:3px 8px;">${e(c.card.badge)}</span>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>`
    : '';
  const callout = c.callout
    ? `
              <tr>
                <td style="padding:0 0 20px 0;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${COLORS.calloutBg};border-radius:12px;">
                    <tr>
                      <td style="font-family:${FONT};font-size:14px;line-height:20px;font-weight:600;color:${COLORS.calloutText};padding:12px;">${e(c.callout)}</td>
                    </tr>
                  </table>
                </td>
              </tr>`
    : '';
  const codeBlock = c.code
    ? `
              <tr>
                <td style="padding:0 0 20px 0;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:${COLORS.codeBg};border-radius:12px;">
                    <tr>
                      <td align="center" style="font-family:${FONT};font-size:26px;line-height:36px;font-weight:700;letter-spacing:4px;color:${COLORS.primary};padding:16px 12px;">${e(c.code)}</td>
                    </tr>
                  </table>
                </td>
              </tr>`
    : '';
  const secondaryLink = c.secondaryLink
    ? `
              <tr>
                <td align="center" style="padding:0 0 24px 0;">
                  <a href="${e(c.secondaryLink.url)}" target="_blank" style="font-family:${FONT};font-size:14px;line-height:20px;font-weight:600;color:${COLORS.primary};text-decoration:underline;">${e(c.secondaryLink.label)}</a>
                </td>
              </tr>`
    : '';
  const note = c.note
    ? `
              <tr>
                <td style="font-family:${FONT};font-size:13px;line-height:20px;color:${COLORS.muted};padding:0 0 16px 0;">${e(c.note)}</td>
              </tr>`
    : '';
  const footerLine = (parts: ReadonlyArray<FooterPart>) =>
    parts
      .map((part) =>
        typeof part === 'string'
          ? e(part)
          : `<a href="${e(part.url)}" target="_blank" style="color:${COLORS.muted};text-decoration:underline;">${e(part.label)}</a>`,
      )
      .join('');
  const footer =
    footerLine(c.footer) +
    (c.footerNote ? `<div style="padding:8px 0 0 0;">${footerLine(c.footerNote)}</div>` : '');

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
              </tr>${callout}${codeBlock}${card}
              <tr>
                <td style="${text}font-size:15px;line-height:24px;font-weight:600;padding:0 0 8px 0;">${e(c.listHeading)}</td>
              </tr>
              <tr>
                <td style="padding:0 0 16px 0;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${points}
                  </table>
                </td>
              </tr>
              <tr>
                <td align="center" style="padding:0 0 ${c.secondaryLink ? 12 : 24}px 0;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                    <tr>
                      <td align="center" style="background-color:${COLORS.primary};border-radius:12px;">
                        <a href="${e(c.button.url)}" target="_blank" style="display:block;padding:13px 16px;font-family:${FONT};font-size:15px;line-height:22px;font-weight:600;color:${COLORS.onPrimary};text-decoration:none;">${e(c.button.label)}</a>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>${secondaryLink}${note}
              <tr>
                <td style="border-top:1px solid ${COLORS.divider};padding:16px 0 0 0;font-family:${FONT};font-size:12px;line-height:18px;color:${COLORS.muted};">${footer}</td>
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
    ...(c.code ? [c.code, ''] : []),
    ...(c.callout ? [c.callout, ''] : []),
    ...(c.card ? [c.card.title, c.card.price, c.card.badge, ''] : []),
    c.listHeading,
    ...c.points.map((p) => `${TEXT_BULLET[p.icon]} ${p.text}${p.url ? `: ${p.url}` : ''}`),
    '',
    `${c.button.label}: ${c.button.url}`,
    ...(c.secondaryLink ? [`${c.secondaryLink.label}: ${c.secondaryLink.url}`] : []),
    '',
    ...(c.note ? [c.note, ''] : []),
    '--',
    textFooterLine(c.footer),
    ...(c.footerNote ? [textFooterLine(c.footerNote)] : []),
    '',
  ].join('\n');
}

function textFooterLine(parts: ReadonlyArray<FooterPart>): string {
  return parts.map((part) => (typeof part === 'string' ? part : `${part.label}: ${part.url}`)).join('');
}

export function renderEmail(message: EmailMessage, options: RenderEmailOptions): RenderedEmail {
  const unsubscribe =
    message.kind === 'WELCOME' || message.kind === 'ADDRESS_CODE'
      ? null
      : (options.unsubscribe ?? null);
  const content = contentFor(message, options.webBaseUrl.replace(/\/+$/, ''), unsubscribe);
  return { subject: content.subject, html: renderHtml(content), text: renderText(content) };
}
