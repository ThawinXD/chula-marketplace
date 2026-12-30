import { LIMITS, RATE_LIMITS } from "@chula-marketplace/shared";

/**
 * How the site works, in one place: the first-login intro (/welcome/intro), the help page (/guide)
 * and the "what's next" list after publishing all read from here.
 */

export type GuideIcon =
  | "search"
  | "message"
  | "shield"
  | "camera"
  | "check"
  | "renew"
  | "mail"
  | "user"
  | "lock"
  | "help";

export interface GuideStep {
  icon: GuideIcon;
  title: string;
  description: string;
}

export interface GuideSetting extends GuideStep {
  href: string;
}

const GRACE_DAYS = Math.max(1, Math.round(LIMITS.graceHours / 24));

export const GUIDE_TITLE = "วิธีใช้งาน";
export const GUIDE_HREF = "/guide";
export const EMAIL_SETTINGS_HREF = "/me/notifications?tab=email";

export const BUY_TITLE = "ซื้อของ";
export const BUY_STEPS: readonly GuideStep[] = [
  {
    icon: "search",
    title: "หาของที่อยากได้",
    description: "ค้นหา หรือเลือกหมวดหมู่และตึก",
  },
  {
    icon: "message",
    title: "กดดูช่องทางติดต่อ",
    description: "ดูได้เมื่อเข้าสู่ระบบ แล้วทักผู้ขายได้เลย",
  },
  {
    icon: "shield",
    title: "นัดดูของจริงก่อนโอน",
    description: "เราไม่รับชำระเงิน และไม่รับประกันการซื้อขาย",
  },
];

const MARK_SOLD_STEP: GuideStep = {
  icon: "check",
  title: "ขายได้แล้ว กด “ขายแล้ว”",
  description: "ในประกาศของฉัน คนอื่นจะได้ไม่ทักมาอีก",
};

const RENEW_STEP: GuideStep = {
  icon: "renew",
  title: "ยังไม่ขาย ต่ออายุได้",
  description: `ภายใน ${GRACE_DAYS} วันหลังหมดอายุ ก่อนรูปถูกลบถาวร`,
};

export const SELL_TITLE = "ขายของ";
export const SELL_STEPS: readonly GuideStep[] = [
  {
    icon: "camera",
    title: "ลงประกาศ",
    description: `ใส่รูป ราคา และช่องทางติดต่อ แสดง ${LIMITS.listingDays} วัน`,
  },
  MARK_SOLD_STEP,
  RENEW_STEP,
];

export const AFTER_PUBLISH_TITLE = "ต่อไปทำอะไร";
export const AFTER_PUBLISH_STEPS: readonly GuideStep[] = [
  {
    icon: "message",
    title: "รอผู้ซื้อทักมา",
    description: "ทาง LINE, Instagram หรือ Facebook ที่ใส่ไว้",
  },
  MARK_SOLD_STEP,
  RENEW_STEP,
];

export const SETTINGS_TITLE = "ตั้งค่าที่ควรรู้";
const EMAIL_SETTING: GuideSetting = {
  icon: "mail",
  title: "อีเมลแจ้งเตือน",
  description: "เลือกเรื่องที่อยากให้ส่ง หรือเปลี่ยนอีเมลที่รับ",
  href: EMAIL_SETTINGS_HREF,
};
const PROFILE_SETTING: GuideSetting = {
  icon: "user",
  title: "โปรไฟล์และช่องทางติดต่อ",
  description: "เปลี่ยนชื่อ รูป และบันทึกหอกับช่องทางไว้ใช้ตอนลงขาย",
  href: "/me/profile",
};
export const SETTINGS: readonly GuideSetting[] = [
  EMAIL_SETTING,
  PROFILE_SETTING,
  {
    icon: "lock",
    title: "ข้อมูลและความเป็นส่วนตัว",
    description: "ดาวน์โหลดข้อมูล หรือลบบัญชี",
    href: "/me/privacy",
  },
];

export interface IntroStep {
  title: string;
  items: readonly GuideStep[];
}

export const INTRO_STEPS: readonly IntroStep[] = [
  { title: BUY_TITLE, items: BUY_STEPS },
  { title: SELL_TITLE, items: SELL_STEPS },
  {
    title: SETTINGS_TITLE,
    items: [
      EMAIL_SETTING,
      PROFILE_SETTING,
      {
        icon: "help",
        title: "อยากดูอีกครั้ง",
        description: `เปิด “${GUIDE_TITLE}” ได้ในหน้าบัญชี`,
      },
    ],
  },
];

export const FAQ_TITLE = "คำถามที่พบบ่อย";
export const FAQ: readonly { question: string; answer: string }[] = [
  {
    question: "ต่ออายุไม่ทัน ทำอย่างไร",
    answer: `ถ้าเกิน ${GRACE_DAYS} วันหลังหมดอายุ รูปและช่องทางติดต่อจะถูกลบถาวรและต่ออายุไม่ได้ แต่ลงประกาศใหม่ได้ทุกเมื่อ`,
  },
  {
    question: "แก้ไขประกาศที่ลงแล้วได้ไหม",
    answer: "ได้ ตอนที่ประกาศยังแสดงอยู่ เปิด “ประกาศของฉัน” แล้วกด “แก้ไข” การแก้ไขไม่เปลี่ยนวันหมดอายุ",
  },
  {
    question: "ดูช่องทางติดต่อได้กี่ครั้ง",
    answer: `วันละ ${RATE_LIMITS.contact.points} ครั้ง เปิดดูประกาศเดิมซ้ำภายใน 24 ชั่วโมงไม่นับเพิ่ม`,
  },
  {
    question: "เจอประกาศน่าสงสัย ทำอย่างไร",
    answer: "กด “รายงานประกาศ” ในหน้าประกาศนั้น และอย่าโอนเงินให้ผู้ขาย ผู้ขายจะไม่เห็นว่าใครเป็นผู้รายงาน",
  },
];
