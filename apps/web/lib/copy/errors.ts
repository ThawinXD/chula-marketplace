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

export const REPORT_REASON_LABELS: Readonly<Record<ReportReason, string>> = {
  SCAM: "หลอกลวง / โกง",
  PROHIBITED_ITEM: "สินค้าต้องห้าม",
  FAKE_CONTACT: "ช่องทางติดต่อไม่ถูกต้อง",
  SPAM: "สแปม / ลงประกาศซ้ำ",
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
    case "OFFLINE":
      return "ดูช่องทางติดต่อไม่ได้ชั่วคราว ลองใหม่ภายหลัง";
    default:
      return "ไม่สามารถดูช่องทางติดต่อได้ในขณะนี้ ลองใหม่อีกครั้ง";
  }
}

export const PHOTO_UPLOAD_COPY = {
  unsupportedFormat: "รูปนี้ใช้ไม่ได้ เลือกไฟล์ JPEG หรือ PNG",
  tooLargeAfterResize: "รูปนี้ใหญ่เกินไป ลองเลือกรูปอื่น",
  tooManySelected: `ใส่ได้สูงสุด ${LIMITS.imagesPerListing.max} รูป ระบบเพิ่มให้ ${LIMITS.imagesPerListing.max} รูปแรก`,
  uploadLimitReached: `มีรูปที่อัปโหลดแต่ยังไม่ได้ลงประกาศครบ ${LIMITS.maxUnpublishedUploads} รูปแล้ว ลบรูปที่ไม่ใช้ออก หรือรอ 24 ชั่วโมง`,
  rateLimited: "เลือกรูปบ่อยเกินไป รอสักครู่แล้วลองใหม่",
  networkFailed: "อัปโหลดไม่สำเร็จ แตะรูปเพื่อลองใหม่",
  imageInvalidAtIndex: (indexOneBased: number) =>
    `รูปที่ ${indexOneBased} ใช้ไม่ได้ ลบแล้วเลือกรูปใหม่`,
} as const;

export const SELL_FIELD_COPY = {
  images: `ใส่รูปอย่างน้อย ${LIMITS.imagesPerListing.min} รูป`,
  title: `ชื่อสินค้าต้องมี ${LIMITS.titleChars.min}–${LIMITS.titleChars.max} ตัวอักษร`,
  priceThb: `ใส่ราคาเป็นตัวเลข 0–${LIMITS.priceThb.max.toLocaleString("th-TH")} บาท ใส่ 0 ถ้าให้ฟรี`,
  categoryId: "เลือกหมวดหมู่",
  description: `รายละเอียดยาวได้ไม่เกิน ${LIMITS.descriptionMaxChars.toLocaleString("th-TH")} ตัวอักษร`,
  tags: `แท็กยาวได้ไม่เกิน ${LIMITS.tagMaxChars} ตัวอักษร ใส่ได้ ${LIMITS.tagsPerListing} แท็ก`,
  contactLinks: "ใส่ช่องทางติดต่ออย่างน้อย 1 ช่องทาง",
  line: "ใส่ LINE ID (ตัวอักษรอังกฤษ ตัวเลข . - _ ไม่เกิน 20 ตัว) หรือวางลิงก์ line.me",
  instagram: "ใส่ชื่อผู้ใช้ Instagram หรือวางลิงก์จาก instagram.com",
  facebook: "วางลิงก์โปรไฟล์จาก facebook.com หรือ m.me",
  contactVisibilityAck: "ติ๊กรับทราบก่อนลงประกาศ",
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
  "ระบบไม่พร้อมใช้งานชั่วคราว ยังดูประกาศที่แคชไว้ได้ แต่ค้นหา ลงขาย และดูช่องทางติดต่อไม่ได้ในขณะนี้";

export const DEGRADED_SEARCH_COPY =
  "ค้นหาไม่ได้ชั่วคราว ยังเลือกดูตามหมวดหมู่และตัวกรองได้ตามปกติ";
