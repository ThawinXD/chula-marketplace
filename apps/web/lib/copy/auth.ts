/** Thai copy for the login and sign-up screens. */
export const AUTH_COPY = {
  brandName: "ตลาดหอ",
  tagline: "ซื้อขายของมือสองกับเพื่อนในหอจุฬาฯ ง่าย ปลอดภัย ไม่มีค่าธรรมเนียม",
  closeLabel: "ปิด",
  backLabel: "ย้อนกลับ",

  // Login (mobile 3.1, desktop card 3.7; desktop /signup shows the same card)
  cardTitle: "เข้าสู่ระบบหรือสมัครสมาชิก",
  cardSubtitle: "ใช้บัญชี Google ของคุณ ไม่ต้องตั้งรหัสผ่าน บัญชีใหม่จะถูกสร้างให้อัตโนมัติ",
  googleLogin: "ลงชื่อเข้าใช้ด้วย Google",
  googleChooseOther: "เลือกบัญชีอื่น",
  noAccountHint: "ยังไม่มีบัญชี? ระบบจะสร้างบัญชีให้อัตโนมัติเมื่อเข้าสู่ระบบครั้งแรก",
  chulaHint: "ใช้อีเมล @student.chula.ac.th เพื่อรับป้าย “นิสิตจุฬาฯ ยืนยันแล้ว”",
  googleDataHint: "เราได้รับเพียงชื่อ อีเมล และรูปโปรไฟล์จาก Google",
  noPasswordHint: "ไม่เห็นรหัสผ่านของคุณ",
  browseWithoutLogin: "ดูประกาศต่อโดยไม่เข้าสู่ระบบ",
  backToListings: "← กลับไปดูประกาศ",
  terms: "ข้อกำหนดการใช้งาน",
  privacy: "ประกาศความเป็นส่วนตัว",

  // Sign up (mobile 3.2)
  signupTitle: "สมัครสมาชิก",
  signupHeading: "สมัครง่าย ๆ ใน 2 ขั้นตอน",
  signupSteps: [
    { title: "เลือกบัญชี Google", description: "ไม่ต้องตั้งรหัสผ่านใหม่ ใช้บัญชีที่มีอยู่แล้ว" },
    {
      title: "อ่านและรับทราบข้อตกลง",
      description: "ข้อกำหนดการใช้งานและประกาศความเป็นส่วนตัว แล้วเริ่มใช้งานได้ทันที",
    },
  ],
  signupDataTitle: "ข้อมูลที่เราได้รับจาก Google",
  signupDataName: "ชื่อและรูปโปรไฟล์ แสดงบนประกาศของคุณ",
  signupDataEmail: "อีเมล ใช้ส่งการแจ้งเตือนเท่านั้น ไม่แสดงต่อผู้อื่น",
  verifiedBadge: "นิสิตจุฬาฯ ยืนยันแล้ว",
  verifiedBody: "สมัครด้วยอีเมล @student.chula.ac.th เพื่อรับป้ายนี้ ผู้ซื้อจะมั่นใจมากขึ้น",
  googleSignup: "สมัครใช้งานด้วย Google",
  haveAccount: "มีบัญชีอยู่แล้ว?",
  loginLink: "เข้าสู่ระบบ",
} as const;

/**
 * Errors where signing in with the same Google account cannot work, so the
 * Google button offers to pick another account instead.
 */
const CHOOSE_OTHER_ACCOUNT_ERRORS = new Set(["CHULA_ACCOUNT_REQUIRED", "ACCOUNT_BANNED"]);

export function googleButtonLabel(
  errorCode: string | null | undefined,
  fallback: string,
): string {
  return errorCode && CHOOSE_OTHER_ACCOUNT_ERRORS.has(errorCode)
    ? AUTH_COPY.googleChooseOther
    : fallback;
}
