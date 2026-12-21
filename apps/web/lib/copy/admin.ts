import {
  LIMITS,
  UuidSchema,
  type AccessLogEventType,
  type AccessLogPurpose,
  type AnnouncementPhase,
  type AnnouncementTone,
  type ErrorCode,
  type ItemStatus,
  type LegalHoldReason,
  type LegalHoldReleaseReason,
  type Phase,
  type ProfileResetReason,
  type RemovalReason,
  type ReportReason,
  type TakedownChannel,
  type TakedownGrounds,
  type TakedownRejectReason,
  type TakedownRequester,
  type TakedownStatus,
  type UserStatus,
} from "@chula-marketplace/shared";
import { formatRelativeThaiTime, formatThaiShortDate } from "@/lib/format";

export const ADMIN_REPORT_REASON_LABELS: Readonly<Record<ReportReason, string>> = {
  SCAM: "หลอกลวง / มิจฉาชีพ",
  PROHIBITED_ITEM: "สินค้าต้องห้าม",
  FAKE_CONTACT: "ช่องทางติดต่อปลอม",
  SPAM: "สแปม / ประกาศซ้ำ",
  OTHER: "อื่น ๆ",
};

/** Examples shown under "สินค้าต้องห้าม" in the admin removal reason menu. */
export const ADMIN_PROHIBITED_ITEM_HINT = "บุหรี่ไฟฟ้า ยา อาวุธ ของปลอม แอลกอฮอล์";

export const ADMIN_REPORT_REASON_SHORT: Readonly<Record<ReportReason, string>> = {
  SCAM: "หลอกลวง",
  PROHIBITED_ITEM: "สินค้าต้องห้าม",
  FAKE_CONTACT: "ช่องทางติดต่อปลอม",
  SPAM: "สแปม",
  OTHER: "อื่น ๆ",
};

export const LEGAL_HOLD_REASON_LABELS: Readonly<Record<LegalHoldReason, string>> = {
  SCAM_EVIDENCE: "เก็บหลักฐานการหลอกลวง",
  POLICE_REPORT: "แจ้งความ",
  OFFICIAL_REQUEST: "คำขอจากหน่วยงาน",
  TAKEDOWN_REVIEW: "ตรวจคำขอลบเนื้อหา",
  BAN_REVIEW: "ตรวจก่อนแบน",
};

export const LEGAL_HOLD_RELEASE_LABELS: Readonly<Record<LegalHoldReleaseReason, string>> = {
  CASE_CLOSED: "คดีหรือคำขอสิ้นสุดแล้ว",
  NO_LONGER_NEEDED: "ไม่จำเป็นต้องเก็บไว้แล้ว",
  SET_IN_ERROR: "ตั้งระงับไว้โดยผิดพลาด",
};

export const PROFILE_RESET_REASON_LABELS: Readonly<Record<ProfileResetReason, string>> = {
  CONTACT_DETAILS: "มีช่องทางติดต่อในชื่อหรือรูป",
  OFFENSIVE: "เนื้อหาไม่เหมาะสมหรือหยาบคาย",
  IMPERSONATION: "แอบอ้างเป็นบุคคลอื่น",
  OTHER: "ผิดข้อกำหนดอื่น ๆ",
};

/** Channel names for the takedown form's select. */
export const TAKEDOWN_CHANNEL_LABELS: Readonly<Record<TakedownChannel, string>> = {
  EMAIL: "อีเมล",
  LETTER: "จดหมาย",
  OFFICIAL_ORDER: "คำสั่งทางการ",
};

/** How a takedown request arrived, as read in a sentence ("ได้รับ 4 ธ.ค. ทางอีเมล"). */
export const TAKEDOWN_CHANNEL_VIA_LABELS: Readonly<Record<TakedownChannel, string>> = {
  EMAIL: "ทางอีเมล",
  LETTER: "ทางจดหมาย",
  OFFICIAL_ORDER: "ตามคำสั่งทางการ",
};

export const TAKEDOWN_REQUESTER_LABELS: Readonly<Record<TakedownRequester, string>> = {
  RIGHTS_HOLDER: "เจ้าของสิทธิ์",
  AUTHORITY: "หน่วยงานรัฐ",
  INDIVIDUAL: "บุคคลทั่วไป",
  OTHER: "อื่น ๆ",
};

export const TAKEDOWN_GROUND_LABELS: Readonly<Record<TakedownGrounds, string>> = {
  IP_INFRINGEMENT: "ละเมิดลิขสิทธิ์หรือเครื่องหมายการค้า",
  ILLEGAL_ITEM: "สินค้าผิดกฎหมาย",
  PERSONAL_DATA: "ข้อมูลส่วนบุคคล",
  DEFAMATION: "หมิ่นประมาท",
  OTHER: "อื่น ๆ",
};

export const TAKEDOWN_REJECT_REASON_LABELS: Readonly<Record<TakedownRejectReason, string>> = {
  NOT_UNLAWFUL: "ไม่เข้าข่ายผิดกฎหมายหรือไม่ผิดข้อกำหนด",
  INSUFFICIENT_DETAIL: "รายละเอียดไม่เพียงพอต่อการพิจารณา",
  ALREADY_ENDED: "ประกาศสิ้นสุดแล้ว",
  OTHER: "เหตุผลอื่น ๆ",
};

export const ACCESS_LOG_PURPOSE_LABELS: Readonly<Record<AccessLogPurpose, string>> = {
  REPORT_REVIEW: "ตรวจสอบรายงานประกาศ",
  OFFICIAL_REQUEST: "ตรวจสอบตามคำขอหน่วยงาน",
  SECURITY_INCIDENT: "ตรวจสอบเหตุการณ์ความปลอดภัย",
  USER_REQUEST: "ตรวจสอบตามคำขอเจ้าของบัญชี",
};

export const ADMIN_PHASE_LABELS: Readonly<Record<Phase, string>> = {
  LIVE: "แสดงอยู่",
  GRACE: "ช่วงต่ออายุ",
  DUE_FOR_PURGE: "รออัปเดตลบ",
  UNDER_REVIEW: "รอตรวจ",
  ENDED: "สิ้นสุด",
};

export const ADMIN_USER_STATUS_LABELS: Readonly<Record<UserStatus, string>> = {
  ACTIVE: "ใช้งาน",
  BANNED: "ถูกแบน",
  DELETED: "ลบบัญชีแล้ว",
};

export const ANNOUNCEMENT_TONE_LABELS: Readonly<Record<AnnouncementTone, string>> = {
  INFO: "ข้อมูล (ฟ้า)",
  WARNING: "เตือน (เหลือง)",
};

export const ANNOUNCEMENT_PHASE_LABELS: Readonly<Record<AnnouncementPhase, string>> = {
  LIVE: "กำลังแสดง",
  SCHEDULED: "ตั้งเวลาไว้",
  ENDED: "สิ้นสุดแล้ว",
  CANCELLED: "ยกเลิกแล้ว",
};

export const TAKEDOWN_STATUS_LABELS: Readonly<Record<TakedownStatus, string>> = {
  PENDING: "รอดำเนินการ",
  REMOVED: "ลบแล้ว",
  REJECTED: "ปฏิเสธ",
};

export const ADMIN_REMOVAL_REASON_LABELS: Readonly<Record<RemovalReason, string>> = {
  ...ADMIN_REPORT_REASON_LABELS,
  LEGAL_TAKEDOWN: "คำขอลบเนื้อหาตามกฎหมาย",
  SELLER_BANNED: "บัญชีผู้ขายถูกแบน",
};

/** Short removal reasons for parentheses after a date, e.g. "ลบ 4 ธ.ค. (หลอกลวง)". */
export const ADMIN_REMOVAL_REASON_SHORT: Readonly<Record<RemovalReason, string>> = {
  ...ADMIN_REPORT_REASON_SHORT,
  LEGAL_TAKEDOWN: "คำขอลบเนื้อหา",
  SELLER_BANNED: "แบนผู้ขาย",
};

export const ACCESS_LOG_EVENT_LABELS: Readonly<Record<AccessLogEventType, string>> = {
  AUTH_LOGIN: "เข้าสู่ระบบ",
  AUTH_LOGOUT: "ออกจากระบบ",
  SESSION_REVOKED: "ปิดเซสชัน",
  SUSPICIOUS_SESSION: "เข้าสู่ระบบผิดปกติ",
  POLICY_ACK_RECORDED: "รับทราบข้อกำหนด",
  CONSENT_RECORDED: "บันทึกความยินยอม",
  LISTING_CREATED: "ลงประกาศ",
  LISTING_UPDATED: "แก้ไขประกาศ",
  LISTING_RENEWED: "ต่ออายุประกาศ",
  LISTING_SOLD: "ขายประกาศแล้ว",
  LISTING_REMOVED: "ผู้ขายลบประกาศ",
  CONTACT_VIEWED: "ดูช่องทางติดต่อ",
  REPORT_SUBMITTED: "ส่งรายงาน",
  LISTING_AUTO_HIDDEN: "ซ่อนประกาศอัตโนมัติ",
  LISTING_RESTORED: "คืนสถานะประกาศ",
  LISTING_REMOVED_BY_ADMIN: "ผู้ดูแลลบประกาศ",
  USER_BANNED: "แบนผู้ใช้",
  LEGAL_HOLD_SET: "ตั้งระงับเป็นหลักฐาน",
  LEGAL_HOLD_RELEASED: "ปลดการระงับ",
  TAKEDOWN_REQUEST_RECEIVED: "บันทึกคำขอลบเนื้อหา",
  TAKEDOWN_DECIDED: "ตัดสินคำขอลบเนื้อหา",
  ANNOUNCEMENT_CREATED: "สร้างประกาศทั้งเว็บ",
  ANNOUNCEMENT_UPDATED: "แก้ไขประกาศทั้งเว็บ",
  ANNOUNCEMENT_ENDED: "หยุด/ยกเลิกประกาศทั้งเว็บ",
  IMAGES_PURGED: "ลบรูปภาพถาวร",
  PROFILE_UPDATED: "อัปเดตโปรไฟล์",
  AVATAR_CHANGED: "เปลี่ยนรูปโปรไฟล์",
  AVATAR_REMOVED: "ลบรูปโปรไฟล์",
  PROFILE_RESET_BY_ADMIN: "ผู้ดูแลรีเซ็ตโปรไฟล์",
  DEFAULT_CONTACTS_SAVED: "บันทึกช่องทางติดต่อเริ่มต้น",
  ACCOUNT_DATA_EXPORTED: "ดาวน์โหลดข้อมูลบัญชี",
  ACCOUNT_DELETED: "ลบบัญชี",
  ADMIN_LOG_ACCESSED: "ผู้ดูแลค้นหา access log",
};

export function shortHexId(id: string): string {
  return `#${id.replace(/-/g, "").slice(0, 4)}`;
}

/** Status label for a listing in the admin console; the badge and the plain-text previews share it. */
export function adminItemStatusLabel(phase: Phase, status: ItemStatus): string {
  if (phase === "UNDER_REVIEW") return ADMIN_PHASE_LABELS.UNDER_REVIEW;
  if (phase === "LIVE") return ADMIN_PHASE_LABELS.LIVE;
  if (phase === "GRACE") return ADMIN_PHASE_LABELS.GRACE;
  if (phase === "DUE_FOR_PURGE") return "กำลังลบรูป";
  if (status === "REMOVED_BY_ADMIN") return "ลบโดยผู้ดูแล";
  if (status === "SOLD") return "ขายแล้ว";
  return ADMIN_PHASE_LABELS.ENDED;
}

/**
 * Short state of a listing with its date, for dialog summaries and listing rows:
 * "ลบโดยผู้ดูแล 4 ธ.ค.", "ขายแล้ว 3 ธ.ค.", "สิ้นสุด 2 ธ.ค.", or the live status label.
 */
export function adminItemStateWithDate(item: {
  phase: Phase;
  status: ItemStatus;
  endedAt: string | null;
}): string {
  const label = adminItemStatusLabel(item.phase, item.status);
  if (!item.endedAt) return label;
  if (item.status === "REMOVED_BY_ADMIN" || item.status === "SOLD") {
    return `${label} ${formatThaiShortDate(item.endedAt)}`;
  }
  if (item.phase === "ENDED" || item.phase === "DUE_FOR_PURGE") {
    return `สิ้นสุด ${formatThaiShortDate(item.endedAt)}`;
  }
  return label;
}

/** "2 ชม.ที่แล้ว", "3 วันที่แล้ว", "เมื่อสักครู่", or a short date after two weeks. */
export function formatAdminRelativeTime(iso: string, now: Date = new Date()): string {
  const relative = formatRelativeThaiTime(iso, now);
  return /(นาที|ชม\.|วัน)$/.test(relative) ? `${relative}ที่แล้ว` : relative;
}

type AccessLogTargetKind = "ITEM" | "USER" | "TAKEDOWN" | "ANNOUNCEMENT";

const ACCESS_LOG_TARGET_KIND: Partial<Record<AccessLogEventType, AccessLogTargetKind>> = {
  CONTACT_VIEWED: "ITEM",
  LISTING_CREATED: "ITEM",
  LISTING_UPDATED: "ITEM",
  LISTING_RENEWED: "ITEM",
  LISTING_SOLD: "ITEM",
  LISTING_REMOVED: "ITEM",
  LISTING_RESTORED: "ITEM",
  LISTING_REMOVED_BY_ADMIN: "ITEM",
  LISTING_AUTO_HIDDEN: "ITEM",
  LEGAL_HOLD_SET: "ITEM",
  LEGAL_HOLD_RELEASED: "ITEM",
  REPORT_SUBMITTED: "ITEM",
  POLICY_ACK_RECORDED: "USER",
  USER_BANNED: "USER",
  PROFILE_RESET_BY_ADMIN: "USER",
  PROFILE_UPDATED: "USER",
  AVATAR_CHANGED: "USER",
  AVATAR_REMOVED: "USER",
  DEFAULT_CONTACTS_SAVED: "USER",
  ACCOUNT_DATA_EXPORTED: "USER",
  ACCOUNT_DELETED: "USER",
  TAKEDOWN_REQUEST_RECEIVED: "TAKEDOWN",
  TAKEDOWN_DECIDED: "TAKEDOWN",
  ANNOUNCEMENT_CREATED: "ANNOUNCEMENT",
  ANNOUNCEMENT_UPDATED: "ANNOUNCEMENT",
  ANNOUNCEMENT_ENDED: "ANNOUNCEMENT",
};

const ACCESS_LOG_TARGET_PREFIX: Readonly<Record<AccessLogTargetKind, string>> = {
  ITEM: "ประกาศ",
  USER: "ผู้ใช้",
  TAKEDOWN: "คำขอ",
  ANNOUNCEMENT: "ข้อความ",
};

/**
 * Target cell of the access log table: "ประกาศ #c3d0" when the event type says what the target
 * is, otherwise just the short ID (sessions, and events whose target can be either kind).
 */
export function accessLogTargetLabel(eventType: string, targetId: string): string {
  const kind = ACCESS_LOG_TARGET_KIND[eventType as AccessLogEventType];
  const short = shortHexId(targetId);
  return kind ? `${ACCESS_LOG_TARGET_PREFIX[kind]} ${short}` : short;
}

/**
 * Extracts a listing UUID from either a bare UUID or a pasted marketplace item URL (`/items/{uuid}`).
 */
export function extractItemIdFromInput(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (UuidSchema.safeParse(trimmed).success) {
    return trimmed;
  }
  const match = /\/items\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:[/?#]|$)/i.exec(
    trimmed,
  );
  if (match?.[1] && UuidSchema.safeParse(match[1]).success) {
    return match[1];
  }
  return null;
}

export type AdminErrorContext =
  | "report_decision"
  | "release_hold"
  | "legal_hold"
  | "user"
  | "takedown"
  | "takedown_reference"
  | "announcement"
  | "access_logs";

export function adminErrorCopy(
  code: ErrorCode | "OFFLINE" | "UNKNOWN",
  context?: AdminErrorContext,
  options?: { overlapMessage?: string },
): string {
  if (code === "OFFLINE") {
    return "เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ การกระทำนี้ยังไม่ถูกบันทึก ลองใหม่อีกครั้ง";
  }
  if (code === "UNAUTHENTICATED") {
    return "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่อีกครั้ง";
  }
  if (code === "POLICY_ACK_REQUIRED") {
    return "ข้อกำหนดมีการเปลี่ยนแปลง กรุณารับทราบข้อกำหนดฉบับล่าสุดก่อนดำเนินการต่อ";
  }
  if (code === "RATE_LIMITED") {
    return "ทำรายการถี่เกินไป กรุณารอสักครู่แล้วลองใหม่";
  }
  if (code === "NOT_FOUND") {
    return "ไม่พบรายการนี้ อาจถูกลบถาวรแล้วหลังสิ้นสุดครบ 90 วัน";
  }
  if (code === "FORBIDDEN") {
    return context === "user"
      ? "ไม่สามารถดำเนินการกับบัญชีผู้ดูแลระบบได้"
      : "ไม่มีสิทธิ์ดำเนินการนี้";
  }
  if (code === "INVALID_STATE") {
    if (context === "user") {
      return "ไม่สามารถทำรายการกับบัญชีนี้ได้ (อาจถูกแบน ลบไปแล้ว หรือเป็นบัญชีของคุณเอง)";
    }
    if (context === "release_hold") {
      return "ประกาศนี้ไม่ได้ระงับไว้แล้ว รีเฟรชเพื่อดูสถานะล่าสุด";
    }
    if (context === "announcement") {
      return "ไม่สามารถแก้ไขข้อความที่เริ่มแสดงหรือสิ้นสุดแล้ว รีเฟรชเพื่อดูสถานะล่าสุด";
    }
    return "ผู้ดูแลคนอื่นตัดสินหรือเปลี่ยนสถานะรายการนี้ไปแล้ว รีเฟรชเพื่อดูผล";
  }
  if (code === "ANNOUNCEMENT_OVERLAP") {
    return (
      options?.overlapMessage ??
      "ช่วงเวลานี้ทับกับข้อความแจ้งข่าวอื่น แสดงได้ครั้งละหนึ่งข้อความ ปรับเวลา หรือหยุดหรือยกเลิกข้อความนั้นก่อน"
    );
  }
  if (code === "VALIDATION_FAILED") {
    if (context === "takedown_reference") {
      return "เลขอ้างอิงมีอีเมลหรือเบอร์โทร ใช้หัวเรื่องอีเมลหรือเลขหนังสือแทน";
    }
    if (context === "access_logs") {
      return `เลือกวัตถุประสงค์ และช่วงเวลาไม่เกิน ${LIMITS.accessLogMaxRangeDays} วัน`;
    }
    if (context === "announcement") {
      return `ตรวจข้อความ ลิงก์ และเวลา: ข้อความ 1–${LIMITS.announcementMaxChars} ตัวอักษร ลิงก์ขึ้นต้นด้วย / หรือ https:// เวลาสิ้นสุดอยู่หลังเวลาเริ่มและห่างกันไม่เกิน ${LIMITS.announcementMaxDays} วัน`;
    }
    return "ข้อมูลไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง";
  }
  return "เกิดข้อผิดพลาด ไม่สามารถทำรายการได้ในขณะนี้";
}
