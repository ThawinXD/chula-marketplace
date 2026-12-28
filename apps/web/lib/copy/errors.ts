import {
  LIMITS,
  RATE_LIMITS,
  type BrowseSort,
  type ErrorCode,
  type Phase,
  type RemovalReason,
  type ReportReason,
} from "@chula-marketplace/shared";
import { hoursFromRetryAfter } from "../format";

export const SORT_LABELS: Readonly<Record<BrowseSort, string>> = {
  relevance: "เกี่ยวข้องที่สุด",
  newest: "ใหม่ล่าสุด",
  price_asc: "ราคาต่ำ → สูง",
  price_desc: "ราคาสูง → ต่ำ",
};

export const PHASE_LABELS: Readonly<Record<Phase, string>> = {
  LIVE: "แสดงอยู่",
  GRACE: "หมดอายุ · ต่ออายุได้",
  DUE_FOR_PURGE: "กำลังลบรูปภาพ",
  UNDER_REVIEW: "รอตรวจสอบ",
  ENDED: "สิ้นสุดแล้ว",
};

export const REMOVAL_REASON_LABELS: Readonly<Record<RemovalReason, string>> = {
  SCAM: "ถูกลบโดยผู้ดูแล: สงสัยว่าหลอกลวง",
  PROHIBITED_ITEM: "ถูกลบโดยผู้ดูแล: สินค้าต้องห้าม",
  FAKE_CONTACT: "ถูกลบโดยผู้ดูแล: ช่องทางติดต่อไม่ถูกต้อง",
  SPAM: "ถูกลบโดยผู้ดูแล: สแปมหรือลงซ้ำ",
  OTHER: "ถูกลบโดยผู้ดูแล: ผิดข้อกำหนดการใช้งาน",
  LEGAL_TAKEDOWN: "ถูกลบตามคำขอลบเนื้อหา",
  SELLER_BANNED: "ถูกลบเนื่องจากบัญชีถูกระงับ",
};

/** Removal reason text without the "ถูกลบโดยผู้ดูแล: " prefix. */
export function removalReasonLabel(reason: RemovalReason): string {
  return REMOVAL_REASON_LABELS[reason].replace(/^ถูกลบโดยผู้ดูแล:\s*/, "");
}

export const REPORT_REASON_LABELS: Readonly<Record<ReportReason, string>> = {
  SCAM: "หลอกลวง / มิจฉาชีพ",
  PROHIBITED_ITEM: "สินค้าต้องห้าม",
  FAKE_CONTACT: "ช่องทางติดต่อปลอม",
  SPAM: "สแปม / ประกาศซ้ำ",
  OTHER: "อื่น ๆ",
};

export function loginErrorCopy(code: string | null | undefined): string | null {
  switch (code) {
    case "CHULA_ACCOUNT_REQUIRED":
      return "ตลาดหอเปิดให้เฉพาะบัญชี @student.chula.ac.th ลองเลือกบัญชีนิสิตของคุณ";
    case "ACCOUNT_BANNED":
      return "บัญชีนี้ถูกระงับการใช้งาน หากคิดว่าเกิดข้อผิดพลาด ติดต่อผู้ดูแลทางอีเมลที่ระบุในข้อกำหนดการใช้งาน";
    case "UNAUTHENTICATED":
      return "เข้าสู่ระบบไม่สำเร็จ หรือยกเลิกกลางทาง กรุณาลองใหม่อีกครั้ง";
    case "RATE_LIMITED":
      return "ลองเข้าสู่ระบบบ่อยเกินไป รอสักครู่แล้วลองใหม่";
    case "OFFLINE":
      return "ระบบปิดปรับปรุงชั่วคราว เข้าสู่ระบบไม่ได้ในขณะนี้ ยังดูประกาศได้ตามปกติ";
    default:
      return null;
  }
}

export function contactErrorCopy(
  code: ErrorCode | "OFFLINE" | "UNKNOWN",
  retryAfterSec?: number,
): string {
  switch (code) {
    case "RATE_LIMITED": {
      const hours = hoursFromRetryAfter(retryAfterSec);
      return `วันนี้ดูช่องทางติดต่อครบ ${RATE_LIMITS.contact.points} ครั้งแล้ว ดูได้อีกครั้งในอีก ${hours} ชั่วโมง`;
    }
    case "CHULA_ACCOUNT_REQUIRED":
      return "ตอนนี้เฉพาะนิสิตจุฬาฯ ที่ยืนยันแล้วจึงดูช่องทางติดต่อได้ เข้าสู่ระบบด้วยบัญชี @student.chula.ac.th";
    case "NOT_FOUND":
      return "ประกาศนี้เพิ่งปิดไป ดูช่องทางติดต่อไม่ได้แล้ว";
    case "UNAUTHENTICATED":
      return "เซสชันหมดอายุ เข้าสู่ระบบอีกครั้งเพื่อดูช่องทางติดต่อ";
    case "POLICY_ACK_REQUIRED":
      return "ข้อกำหนดมีการเปลี่ยนแปลง กรุณารับทราบข้อกำหนดฉบับล่าสุดก่อนดูช่องทางติดต่อ";
    case "OFFLINE":
      return "ดูช่องทางติดต่อไม่ได้ชั่วคราว ลองใหม่ภายหลัง";
    default:
      return "ไม่สามารถดูช่องทางติดต่อได้ในขณะนี้ ลองใหม่อีกครั้ง";
  }
}

/** The sheet shown when the daily contact-reveal quota is used up. */
export const CONTACT_LIMIT_COPY = {
  title: `วันนี้ดูช่องทางติดต่อครบ ${RATE_LIMITS.contact.points} ครั้งแล้ว`,
  body: (retryAfterSec?: number) =>
    `เราจำกัดจำนวนครั้งต่อวัน เพื่อปกป้องช่องทางติดต่อของผู้ขาย ดูได้อีกครั้งใน อีก ${hoursFromRetryAfter(retryAfterSec)} ชั่วโมง`,
} as const;

export const PHOTO_UPLOAD_COPY = {
  unsupportedFormat: "รูปนี้ใช้ไม่ได้ เลือกไฟล์ JPEG หรือ PNG",
  tooLargeAfterResize: "รูปนี้ใหญ่เกินไป ลองเลือกรูปอื่น",
  /** `max` is the server's photos-per-listing setting (GET /meta `limits.imagesPerListing.max`). */
  tooManySelected: (max: number) => `ใส่ได้สูงสุด ${max} รูป ระบบเพิ่มให้ ${max} รูปแรก`,
  /** `max` is `limits.maxUnpublishedUploads` from GET /meta; left out where the page doesn't have it. */
  uploadLimitReached: (max?: number) =>
    `มีรูปที่อัปโหลดแต่ยังไม่ได้ลงประกาศครบ${max === undefined ? "จำนวน" : ` ${max} รูป`}แล้ว ลบรูปที่ไม่ใช้ออก หรือรอ 24 ชั่วโมง`,
  rateLimited: "เลือกรูปบ่อยเกินไป รอสักครู่แล้วลองใหม่",
  networkFailed: "อัปโหลดไม่สำเร็จ แตะรูปเพื่อลองใหม่",
  imageInvalidAtIndex: (indexOneBased: number) =>
    `รูปที่ ${indexOneBased} ใช้ไม่ได้ ลบแล้วเลือกรูปใหม่`,
} as const;

export const SELL_FIELD_COPY = {
  /** `min` is the server's setting (GET /meta `limits.imagesPerListing.min`). */
  images: (min: number) => `ใส่รูปอย่างน้อย ${min} รูป`,
  title: `ชื่อสินค้าต้องมี ${LIMITS.titleChars.min}–${LIMITS.titleChars.max} ตัวอักษร`,
  priceThb: `ใส่ราคาเป็นตัวเลข 0–${LIMITS.priceThb.max.toLocaleString("th-TH")} บาท ใส่ 0 ถ้าให้ฟรี`,
  categoryId: "กรุณาเลือกหมวดหมู่",
  dormBuildingId: "ตึกที่เลือกไม่ถูกต้องหรือไม่มีในระบบ",
  description: `รายละเอียดยาวได้ไม่เกิน ${LIMITS.descriptionMaxChars.toLocaleString("th-TH")} ตัวอักษร`,
  tags: `แท็กยาวได้ไม่เกิน ${LIMITS.tagMaxChars} ตัวอักษร ใส่ได้ ${LIMITS.tagsPerListing} แท็ก`,
  contactLinks: "ใส่ช่องทางติดต่ออย่างน้อย 1 ช่องทาง",
  line: "ใส่ LINE ID (ตัวอักษรอังกฤษ ตัวเลข . - _ ไม่เกิน 20 ตัว) หรือวางลิงก์ line.me",
  instagram: "ใส่ชื่อผู้ใช้ Instagram หรือวางลิงก์จาก instagram.com",
  facebook: "วางลิงก์โปรไฟล์จาก facebook.com หรือ m.me",
  contactVisibilityAck: "ติ๊กรับทราบก่อนลงประกาศ",
} as const;

/** Fixed text on the sell and edit forms. Every number comes from `LIMITS` or from the API. */
export const SELL_FORM_COPY = {
  createTitle: "ลงขายสินค้า",
  editTitle: "แก้ไขประกาศ",
  createSubtitle: `ประกาศแสดงทันที อยู่ได้ ${LIMITS.listingDays} วัน และต่ออายุได้`,
  /** Mobile banner above the form. */
  quotaNotice: (live: number, max: number) =>
    `คุณมีประกาศที่แสดงอยู่ ${live} จาก ${max} รายการ ประกาศใหม่จะแสดง ${LIMITS.listingDays} วัน`,
  /** Desktop pill beside the page title. */
  quotaPill: (live: number, max: number) => `ประกาศที่แสดงอยู่ ${live} จาก ${max} รายการ`,
  /** `untilLabel` is e.g. "หมดอายุใน 13 วัน". */
  editExpiryNotice: (untilLabel: string) => `การแก้ไขไม่เปลี่ยนวันหมดอายุ ประกาศนี้${untilLabel}`,
  expiryNote: `หมดอายุใน ${LIMITS.listingDays} วัน ต่ออายุได้ภายใน ${LIMITS.graceHours / 24} วันหลังหมดอายุ`,
  editSavedNote: "บันทึกแล้ว ประกาศจะอัปเดตทันที",
  /** `min` and `max` are the server's settings (GET /meta `limits.imagesPerListing`). */
  photosLabel: (min: number, max: number) => (min === max ? `รูปภาพ (${max} รูป)` : `รูปภาพ (${min}–${max} รูป)`),
  photosCreateSubtitle: "รูปแรกคือรูปหลัก ลากเพื่อเรียงลำดับ",
  photosEditSubtitle: "รูปที่ถูกแทนที่หรือลบออก จะถูกลบถาวรเมื่อกดบันทึก",
  photosEditHelper: "รูปที่ถูกแทนที่หรือลบออกจะถูกลบถาวรเมื่อกดบันทึก",
  photosPrivacy: "ระบบจะลบข้อมูลตำแหน่ง (GPS) และข้อมูลกล้องออกจากรูปให้อัตโนมัติ",
  tagsLabel: `แท็ก (สูงสุด ${LIMITS.tagsPerListing})`,
  tagsPlaceholder: "พิมพ์แท็กแล้วกด Enter",
  contactsSubtitle: "ใส่อย่างน้อย 1 ช่องทาง จะแสดงเฉพาะผู้ใช้ที่เข้าสู่ระบบ และถูกลบเมื่อประกาศสิ้นสุด",
  contactAck: "ฉันรับทราบว่าช่องทางติดต่อนี้จะแสดงต่อผู้ใช้ทุกคนที่เข้าสู่ระบบ",
  rememberContacts: "จำช่องทางติดต่อนี้ไว้ใช้ครั้งหน้า",
  updateSavedContacts: "อัปเดตช่องทางที่บันทึกไว้ด้วย",
  rememberContactsDescription:
    "บันทึกไว้ในบัญชีของคุณเท่านั้น ไม่แสดงต่อผู้อื่น แก้หรือลบได้ที่หน้าโปรไฟล์",
  prefilledContacts: "กรอกจากช่องทางที่บันทึกไว้",
  dormFromProfile: "เลือกไว้จากโปรไฟล์ของคุณ",
  noDormDescription: "ประกาศจะไม่แสดงตึก",
  /** Toast when the form is submitted with fields still wrong or missing. */
  missingFields: (count: number, isEdit = false) =>
    `กรอกข้อมูลให้ครบก่อน${isEdit ? "บันทึก" : "ลงประกาศ"} (${count} ช่อง)`,
  publishingTitle: "กำลังลงประกาศ…",
  savingTitle: "กำลังบันทึกการแก้ไข…",
  publishingBody: "กำลังตรวจรูปและลบข้อมูลตำแหน่ง อาจใช้เวลาสักครู่ อย่าปิดหน้านี้",
  publishedTitle: "ลงประกาศแล้ว",
  /** `untilLabel` is e.g. "หมดอายุใน 14 วัน", `dateLabel` e.g. "19 ธ.ค.". */
  publishedSubtitle: (untilLabel: string, dateLabel: string) =>
    `ผู้ซื้อเห็นประกาศนี้แล้ว ${untilLabel} (${dateLabel})`,
  previewTitle: "ตัวอย่างในหน้าแรก",
  previewSubtitle: "อัปเดตตามที่กรอก",
  previewJustPosted: "เพิ่งลง",
  previewTitlePlaceholder: "ชื่อสินค้า",
  prohibitedTitle: "ห้ามลงขาย",
  prohibitedItems:
    "บุหรี่ไฟฟ้า · ยาที่ต้องใช้ใบสั่งแพทย์ · อาวุธ · ของปลอม · เครื่องดื่มแอลกอฮอล์ · ของผิดกฎหมายอื่น",
  termsLink: "อ่านข้อกำหนดการใช้งาน",
  createSideNote: "ประกาศแสดงทันทีหลังกดลงประกาศ ไม่ต้องรออนุมัติ ผู้ใช้รายงานประกาศที่ผิดข้อกำหนดได้",
  editSideNote: "แก้ไขได้เฉพาะประกาศที่แสดงอยู่ ประกาศที่หมดอายุต้องต่ออายุก่อน",
  sessionExpiredTitle: "เซสชันหมดอายุ",
  sessionExpiredBody:
    "เข้าสู่ระบบอีกครั้งเพื่อลงประกาศต่อ ข้อมูลและรูปที่กรอกไว้ยังอยู่ในเครื่องนี้ ไม่ต้องกรอกใหม่",
  sessionExpiredEditBody:
    "เข้าสู่ระบบอีกครั้งเพื่อบันทึกการแก้ไขต่อ ข้อมูลและรูปที่กรอกไว้ยังอยู่ในเครื่องนี้ ไม่ต้องกรอกใหม่",
  later: "ไว้ทีหลัง",
} as const;

export function sellBannerErrorCopy(
  code: ErrorCode | "OFFLINE" | "UNKNOWN",
  options?: { retryAfterSec?: number; max?: number; isEdit?: boolean },
): string {
  switch (code) {
    case "QUOTA_EXCEEDED":
      return `ลงประกาศครบ ${options?.max ?? 5} รายการแล้ว`;
    case "RATE_LIMITED": {
      const hours = hoursFromRetryAfter(options?.retryAfterSec);
      if (options?.isEdit) {
        return `วันนี้แก้ไขประกาศครบ ${RATE_LIMITS.edits.points} ครั้งแล้ว ลองใหม่ได้ในอีก ${hours} ชั่วโมง`;
      }
      return `วันนี้ลงประกาศและต่ออายุครบ ${RATE_LIMITS.publish.points} ครั้งแล้ว ลองใหม่ได้ในอีก ${hours} ชั่วโมง`;
    }
    case "INVALID_STATE":
      return "ประกาศนี้เปลี่ยนสถานะไปแล้ว รีเฟรชเพื่อดูสถานะล่าสุด";
    case "VALIDATION_FAILED":
      return options?.isEdit
        ? "ข้อมูลบางช่องไม่ถูกต้อง กรุณาตรวจสอบก่อนบันทึก"
        : "ข้อมูลบางช่องไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง";
    case "POLICY_ACK_REQUIRED":
      return "ข้อกำหนดมีการเปลี่ยนแปลง กรุณารับทราบข้อกำหนดฉบับล่าสุดก่อนดำเนินการต่อ";
    case "OFFLINE":
      return options?.isEdit
        ? "ระบบปิดปรับปรุงชั่วคราว บันทึกการแก้ไขไม่ได้ในขณะนี้ ข้อมูลที่กรอกไว้ยังอยู่"
        : "ระบบปิดปรับปรุงชั่วคราว ลงประกาศไม่ได้ในขณะนี้ ข้อมูลที่กรอกไว้ยังอยู่";
    default:
      return "เกิดข้อผิดพลาด ไม่สามารถบันทึกประกาศได้ในขณะนี้";
  }
}

export function myListingsErrorCopy(
  code: ErrorCode | "OFFLINE" | "UNKNOWN",
  options?: { retryAfterSec?: number; max?: number; action?: "renew" | "edit" | "end" },
): string {
  switch (code) {
    case "RENEW_WINDOW_CLOSED":
      return "เลยเวลาต่ออายุแล้ว ลงประกาศใหม่ได้ทุกเมื่อ";
    case "RENEW_NOT_AVAILABLE":
      return "ต่ออายุไม่ได้ เพราะประกาศนี้ยังแสดงอยู่ หรือกำลังรอตรวจสอบ";
    case "INVALID_STATE":
      return "ประกาศนี้เปลี่ยนสถานะไปแล้ว รีเฟรชเพื่อดูสถานะล่าสุด";
    case "QUOTA_EXCEEDED":
      return `ลงประกาศครบ ${options?.max ?? 5} รายการแล้ว ปิดประกาศที่ขายแล้วก่อน จึงต่ออายุได้`;
    case "POLICY_ACK_REQUIRED":
      return "ข้อกำหนดมีการเปลี่ยนแปลง กรุณารับทราบข้อกำหนดฉบับล่าสุดก่อนดำเนินการต่อ";
    case "RATE_LIMITED": {
      const hours = hoursFromRetryAfter(options?.retryAfterSec);
      if (options?.action === "edit") {
        return `วันนี้แก้ไขประกาศครบ ${RATE_LIMITS.edits.points} ครั้งแล้ว ลองใหม่ได้ในอีก ${hours} ชั่วโมง`;
      }
      return `วันนี้ลงประกาศและต่ออายุครบ ${RATE_LIMITS.publish.points} ครั้งแล้ว ลองใหม่ได้ในอีก ${hours} ชั่วโมง`;
    }
    case "OFFLINE":
      return "ระบบปิดปรับปรุงชั่วคราว จัดการประกาศไม่ได้ในขณะนี้";
    default:
      return "ไม่สามารถทำรายการได้ในขณะนี้ ลองใหม่อีกครั้ง";
  }
}

export const OFFLINE_BANNER_COPY =
  "ระบบไม่พร้อมใช้งานชั่วคราว ยังดูประกาศได้ แต่ค้นหา ลงขาย และดูช่องทางติดต่อไม่ได้ในขณะนี้";

export const DEGRADED_SEARCH_COPY =
  "ค้นหาไม่ได้ชั่วคราว ยังเลือกดูตามหมวดหมู่และตัวกรองได้ตามปกติ";

/** Search results page when the search engine is down for this query. */
export function searchUnavailableTitle(query: string): string {
  return `ค้นหา “${query}” ไม่ได้ชั่วคราว`;
}

export const SEARCH_UNAVAILABLE_BODY =
  "ระบบค้นหาขัดข้อง ยังดูตามหมวดหมู่ ตึก และราคาได้ตามปกติ";

/** Heading over the listings shown in place of search results while search is down. */
export const SEARCH_UNAVAILABLE_FALLBACK_HEADING = "ประกาศตามตัวกรองนี้";

export const PAGE_NOT_FOUND_TITLE = "ไม่พบหน้านี้";
export const PAGE_NOT_FOUND_BODY = "ลิงก์อาจพิมพ์ผิด หรือหน้านี้ถูกย้ายไปแล้ว";
/** Second line on mobile, where the latest listings follow straight under the message. */
export const PAGE_NOT_FOUND_HINT = "ลองค้นหาหรือดูประกาศล่าสุดด้านล่าง";

export const ERROR_PAGE_TITLE = "เกิดข้อผิดพลาด";

/**
 * Body of the error page. The reference code is the error's digest, which matches the server
 * log entry; without one (an error thrown in the browser) the sentence stops before it.
 */
export function errorPageBody(digest?: string | null): string {
  const base = "ระบบขัดข้องชั่วคราว ลองใหม่อีกครั้ง";
  return digest ? `${base} ถ้ายังไม่ได้ แจ้งทีมพร้อมรหัสอ้างอิง ${digest}` : base;
}

export interface ReportReasonMeta {
  value: ReportReason;
  label: string;
  subtitle: string;
  /** "danger" for reasons where someone may lose money, "warning" for the rest. */
  noticeTone: "danger" | "warning";
  /** One-sentence safety advice shown under the chosen reason. */
  notice: string;
}

export const REPORT_REASONS_UI: readonly ReportReasonMeta[] = [
  {
    value: "SCAM",
    label: REPORT_REASON_LABELS.SCAM,
    subtitle: "ขอให้โอนเงินก่อนนัดดูของ ราคาถูกผิดปกติ หรือรูปไม่ตรงกับของจริง",
    noticeTone: "danger",
    notice:
      "อย่าโอนเงินก่อนเห็นของจริง หากโอนไปแล้ว ให้เก็บแชทและสลิปไว้ แล้วแจ้งความกับตำรวจโดยเร็ว",
  },
  {
    value: "PROHIBITED_ITEM",
    label: REPORT_REASON_LABELS.PROHIBITED_ITEM,
    subtitle: "บุหรี่ไฟฟ้า ยา อาวุธ ของปลอม หรือแอลกอฮอล์",
    noticeTone: "danger",
    notice: "อย่าซื้อหรือนัดรับสินค้าต้องห้าม ผู้ดูแลจะลบประกาศเมื่อตรวจสอบแล้วพบว่าผิดกฎ",
  },
  {
    value: "FAKE_CONTACT",
    label: REPORT_REASON_LABELS.FAKE_CONTACT,
    subtitle: "LINE / Instagram / Facebook ไม่ใช่ของผู้ขาย หรือติดต่อไม่ได้",
    noticeTone: "warning",
    notice: "อย่าโอนเงินให้บัญชีที่อ้างว่าเป็นผู้ขาย บอกเราในรายละเอียดว่าช่องทางไหนมีปัญหา",
  },
  {
    value: "SPAM",
    label: REPORT_REASON_LABELS.SPAM,
    subtitle: "ลงประกาศเดิมซ้ำ ๆ หรือไม่ใช่การขายของ",
    noticeTone: "warning",
    notice: "ใส่ชื่อประกาศที่ซ้ำกันในรายละเอียดได้ เพื่อให้ผู้ดูแลตรวจสอบได้เร็วขึ้น",
  },
  {
    value: "OTHER",
    label: REPORT_REASON_LABELS.OTHER,
    subtitle: "เหตุผลอื่นที่ไม่อยู่ในรายการ",
    noticeTone: "warning",
    notice: "อธิบายสิ่งที่ผิดปกติในประกาศนี้ในรายละเอียด เพื่อให้ผู้ดูแลตรวจสอบได้ตรงจุด",
  },
] as const;

export function reportErrorCopy(
  code: ErrorCode | "OFFLINE" | "UNKNOWN",
  retryAfterSec?: number,
): string {
  switch (code) {
    case "ALREADY_REPORTED":
      return "คุณรายงานประกาศนี้ไปแล้ว ผู้ดูแลจะตรวจสอบ";
    case "RATE_LIMITED": {
      const hours = hoursFromRetryAfter(retryAfterSec);
      return `วันนี้คุณรายงานครบ ${RATE_LIMITS.reports.points} ครั้งแล้ว ลองใหม่ได้ในอีก ${hours} ชั่วโมง`;
    }
    case "INVALID_STATE":
    case "NOT_FOUND":
      return "ประกาศนี้ไม่ได้แสดงอยู่แล้ว (ขายแล้ว หมดอายุ หรือถูกซ่อน) จึงรายงานไม่ได้";
    case "VALIDATION_FAILED":
      return `รายละเอียดยาวเกิน ${LIMITS.reportDetailsMaxChars} ตัวอักษร`;
    case "FORBIDDEN":
      return "ไม่สามารถรายงานประกาศของตัวเองได้";
    case "UNAUTHENTICATED":
      return "เซสชันหมดอายุ เข้าสู่ระบบอีกครั้งเพื่อส่งรายงาน";
    case "POLICY_ACK_REQUIRED":
      return "ข้อกำหนดมีการเปลี่ยนแปลง กรุณารับทราบข้อกำหนดฉบับล่าสุดก่อนส่งรายงาน";
    case "OFFLINE":
      return "ระบบปิดปรับปรุงชั่วคราว ส่งรายงานไม่ได้ในขณะนี้ ลองใหม่ภายหลัง";
    default:
      return "ไม่สามารถส่งรายงานได้ในขณะนี้ ลองใหม่อีกครั้ง";
  }
}

/**
 * Which kind of contact detail a rejected display name seems to hold, only to pick the wording.
 * The shared validator decides whether a name is allowed; this only looks for the three things it
 * can tell apart reliably (a link, a phone-length run of digits, the word LINE), and returns null
 * for anything else it rejects, such as a handle-like token or an "@".
 */
export function customNameContactKind(name: string): "link" | "phone" | "line" | null {
  const cleaned = name.normalize("NFC").trim();
  if (/:\/\/|www\./i.test(cleaned)) return "link";
  if (/\d[\d\s-]{5,}\d/.test(cleaned)) return "phone";
  if (/(^|[^a-z])line([^a-z]|$)|ไลน์/i.test(cleaned)) return "line";
  return null;
}

const CUSTOM_NAME_CONTACT_COPY: Record<"link" | "phone" | "line", string> = {
  link: "ชื่อนี้มีลิงก์ ใส่ช่องทางติดต่อในประกาศแทน",
  phone: "ชื่อนี้มีเบอร์โทร ใส่ช่องทางติดต่อในประกาศแทน",
  line: "ชื่อนี้มีไอดีไลน์ ใส่ช่องทางติดต่อในประกาศแทน",
};

/** Error under the display-name field. `name` is what was typed, used to say what was found. */
export function customNameErrorCopy(reason: "LENGTH" | "CONTACT_INFO", name = ""): string {
  if (reason === "LENGTH") {
    return `ชื่อที่แสดงยาวได้ไม่เกิน ${LIMITS.customNameMaxChars} ตัวอักษร`;
  }
  const kind = customNameContactKind(name);
  return kind
    ? CUSTOM_NAME_CONTACT_COPY[kind]
    : "ชื่อนี้ดูเหมือนช่องทางติดต่อ ใส่ช่องทางติดต่อในประกาศแทน";
}

export function profileErrorCopy(
  code: ErrorCode | "OFFLINE" | "UNKNOWN",
  retryAfterSec?: number,
): string {
  switch (code) {
    case "VALIDATION_FAILED":
      return "ข้อมูลบางช่องไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง";
    case "IMAGE_INVALID":
      return "รูปโปรไฟล์ใช้ไม่ได้ เลือกไฟล์ JPEG หรือ PNG ขนาดไม่เกิน 3 MB";
    case "UPLOAD_LIMIT_REACHED":
      return PHOTO_UPLOAD_COPY.uploadLimitReached();
    case "RATE_LIMITED": {
      const hours = hoursFromRetryAfter(retryAfterSec);
      return `แก้ไขโปรไฟล์บ่อยเกินไป ลองใหม่ได้ในอีก ${hours} ชั่วโมง`;
    }
    case "UNAUTHENTICATED":
      return "เซสชันหมดอายุ เข้าสู่ระบบอีกครั้งเพื่อบันทึกโปรไฟล์";
    case "POLICY_ACK_REQUIRED":
      return "ข้อกำหนดมีการเปลี่ยนแปลง กรุณารับทราบข้อกำหนดฉบับล่าสุดก่อนแก้ไขโปรไฟล์";
    case "OFFLINE":
      return "บันทึกโปรไฟล์ไม่ได้ชั่วคราว ลองใหม่ภายหลัง";
    default:
      return "บันทึกโปรไฟล์ไม่สำเร็จในขณะนี้ ลองใหม่อีกครั้ง";
  }
}

export function accountErrorCopy(
  code: ErrorCode | "OFFLINE" | "UNKNOWN" | "EXPORT_RATE_LIMITED",
  options?: { retryAfterSec?: number; maskedEmail?: string | null },
): string {
  switch (code) {
    case "EXPORT_RATE_LIMITED": {
      const hours = hoursFromRetryAfter(options?.retryAfterSec);
      return `ดาวน์โหลดข้อมูลครบ ${RATE_LIMITS.export.points} ครั้งต่อวันแล้ว ดาวน์โหลดได้อีกใน ${hours} ชั่วโมง`;
    }
    case "REAUTH_REQUIRED":
      return `เพื่อความปลอดภัย ต้องเข้าสู่ระบบใหม่ภายใน ${LIMITS.recentLoginForErasureMinutes} นาทีก่อนลบบัญชี`;
    case "REAUTH_ACCOUNT_MISMATCH":
      return options?.maskedEmail
        ? `เข้าสู่ระบบด้วยคนละบัญชี ต้องใช้บัญชีเดิม (${options.maskedEmail}) จึงจะลบบัญชีนี้ได้`
        : "เข้าสู่ระบบด้วยคนละบัญชี ต้องใช้บัญชีเดิมกับที่กำลังใช้งานอยู่";
    case "POLICY_ACK_REQUIRED":
      return "ข้อกำหนดมีการเปลี่ยนแปลง กรุณารับทราบข้อกำหนดฉบับล่าสุดก่อนดำเนินการต่อ";
    case "OFFLINE":
      return "ระบบปิดปรับปรุงชั่วคราว ทำรายการไม่ได้ในขณะนี้";
    default:
      return "ไม่สามารถทำรายการได้ในขณะนี้ ลองใหม่อีกครั้ง";
  }
}

/** Toast when an email-preference switch couldn't be saved and has flipped back. */
export function emailPreferencesErrorCopy(code: ErrorCode | "OFFLINE" | "UNKNOWN"): string {
  switch (code) {
    case "OFFLINE":
      return "บันทึกการตั้งค่าอีเมลไม่ได้ชั่วคราว ลองใหม่ภายหลัง";
    case "RATE_LIMITED":
      return "เปลี่ยนการตั้งค่าบ่อยเกินไป รอสักครู่แล้วลองใหม่";
    default:
      return "บันทึกการตั้งค่าอีเมลไม่สำเร็จ ลองใหม่อีกครั้ง";
  }
}

export const NOTIFICATION_EMAIL_SEND_FAILED_COPY =
  "ส่งไปที่อีเมลนี้ไม่ได้ ตรวจสอบอีเมลหรือใช้อีเมลอื่น";

/** Inline or toast copy for changing the notification email address. */
export function notificationEmailErrorCopy(
  code: ErrorCode | "OFFLINE" | "UNKNOWN",
  options?: { attemptsLeft?: number; retryAfterSec?: number; verifying?: boolean },
): string {
  switch (code) {
    case "VALIDATION_FAILED":
      return "รูปแบบอีเมลไม่ถูกต้อง";
    case "INVALID_STATE":
      return "อีเมลนี้ใช้รับการแจ้งเตือนหรือเป็นอีเมลบัญชี Google ของคุณอยู่แล้ว";
    case "EMAIL_CODE_INVALID": {
      const left = options?.attemptsLeft;
      if (typeof left === "number" && Number.isFinite(left)) {
        return `รหัสไม่ถูกต้อง ใช้รหัสจากอีเมลล่าสุด เหลืออีก ${Math.max(0, Math.floor(left))} ครั้ง`;
      }
      return "รหัสไม่ถูกต้อง ใช้รหัสจากอีเมลล่าสุด";
    }
    case "EMAIL_CODE_EXPIRED":
      return "รหัสหมดอายุหรือลองผิดเกินกำหนด ขอรหัสใหม่อีกครั้ง";
    case "RATE_LIMITED": {
      const sec = options?.retryAfterSec;
      if (
        typeof sec === "number" &&
        Number.isFinite(sec) &&
        sec > 0 &&
        sec <= LIMITS.emailCodeResendSeconds
      ) {
        return `รอ ${Math.ceil(sec)} วินาทีแล้วลองใหม่`;
      }
      const hours = hoursFromRetryAfter(sec);
      if (options?.verifying) {
        return `ใส่รหัสผิดครบ ${RATE_LIMITS.emailCodeGuess.points} ครั้งต่อวันแล้ว ลองใหม่ได้ใน ${hours} ชั่วโมง`;
      }
      return `ขอรหัสครบ ${RATE_LIMITS.emailCode.points} ครั้งต่อวันแล้ว ลองใหม่ได้ใน ${hours} ชั่วโมง`;
    }
    default:
      return accountErrorCopy(code, { retryAfterSec: options?.retryAfterSec });
  }
}
