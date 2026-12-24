import type { LegalContent } from "./terms";

export const PRIVACY_CONTENT: Record<"th" | "en", LegalContent> = {
  th: {
    title: "ประกาศความเป็นส่วนตัว",
    versionLabel: "ฉบับที่ 4 · 24 ธ.ค. 2569",
    versionLabelLong: "ฉบับที่ 4 · มีผลตั้งแต่วันที่ 24 ธันวาคม 2569",
    summaryTitle: "สรุปสั้น ๆ",
    summaryPoints: [
      { icon: "user", text: "เราเก็บเท่าที่จำเป็น คือ ข้อมูลจากบัญชี Google ประกาศของคุณ และบันทึกการใช้งาน" },
      { icon: "trash", text: "รูปสินค้าและช่องทางติดต่อในประกาศ ถูกลบเมื่อประกาศสิ้นสุด" },
      { icon: "file-text", text: "บันทึกการใช้งาน ต้องเก็บอย่างน้อย 90 วัน ตาม พ.ร.บ. คอมพิวเตอร์" },
      { icon: "download", text: "ดาวน์โหลดข้อมูลของคุณ หรือลบบัญชีได้เอง ที่หน้า “บัญชี”" },
      { icon: "eye", text: "เราไม่ขายข้อมูล ไม่มีโฆษณา และใช้เฉพาะคุกกี้ที่จำเป็น" },
    ],
    summaryNote: "สรุปนี้ช่วยให้อ่านเร็วขึ้นเท่านั้น รายละเอียดครบถ้วนอยู่ในข้อความเต็มด้านล่าง",
    sections: [
      {
        id: "controller",
        heading: "1. ผู้ควบคุมข้อมูลส่วนบุคคล",
        paragraphs: [
          "ประกาศความเป็นส่วนตัวนี้อธิบายการเก็บรวบรวม ใช้ และเปิดเผยข้อมูลส่วนบุคคลภายใต้ พ.ร.บ. คุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 (PDPA) สำหรับบริการตลาดหอ",
        ],
      },
      {
        id: "data-collected",
        heading: "2. ข้อมูลที่เราเก็บ",
        paragraphs: [
          {
            items: [
              "ข้อมูลบัญชีจาก Google (รหัสผู้ใช้ อีเมล ชื่อย่อสาธารณะ และสถานะบัญชี @student.chula.ac.th)",
              "ข้อมูลโปรไฟล์ที่คุณตั้งเอง",
              "อีเมลสำหรับรับการแจ้งเตือน ถ้าคุณตั้งไว้",
              "ข้อมูลประกาศ",
              "รูปสินค้า",
              "ช่องทางติดต่อที่คุณระบุ",
              "การแจ้งเตือนในเว็บเกี่ยวกับประกาศของคุณ และเวลาที่คุณอ่าน",
              "บันทึกการเข้าใช้งาน (IP, User-Agent, เวลา)",
            ],
          },
        ],
      },
      {
        id: "purposes",
        heading: "3. วัตถุประสงค์ ฐานทางกฎหมาย และระยะเวลาเก็บ",
        paragraphs: [
          "เราใช้ข้อมูลเพื่อให้บริการตามสัญญา (ลงขาย ค้นหา แสดงช่องทางติดต่อเมื่อผู้ใช้กดดู) ป้องกันการฉ้อโกงตามประโยชน์อันชอบธรรม และปฏิบัติตามกฎหมาย (เก็บบันทึกการใช้งานไม่น้อยกว่า 90 วันตาม พ.ร.บ. คอมพิวเตอร์)",
          "เราไม่ได้ใช้ความยินยอมเป็นเงื่อนไขของบริการ ตอนเข้าสู่ระบบครั้งแรก คุณ “รับทราบ” ประกาศนี้ ซึ่งไม่ใช่การให้ความยินยอม",
        ],
      },
      {
        id: "visibility",
        heading: "4. ใครเห็นข้อมูลของคุณ",
        paragraphs: [
          "ผู้เยี่ยมชมทั่วไปเห็นเฉพาะชื่อย่อสาธารณะหรือชื่อที่ตั้งเอง รูปโปรไฟล์ที่อัปโหลด และรายละเอียดประกาศ โดยไม่เห็นอีเมลและชื่อเต็มจาก Google",
          "ช่องทางติดต่อในประกาศจะแสดงเฉพาะสมาชิกที่เข้าสู่ระบบและกดปุ่ม “ดูช่องทางติดต่อ” เท่านั้น และไม่ปรากฏในตัวอย่างลิงก์หรืออีเมลแจ้งเตือน",
        ],
      },
      {
        id: "processors",
        heading: "5. ผู้ประมวลผลข้อมูล และการส่งข้อมูลไปต่างประเทศ",
        paragraphs: [
          "เราใช้บริการโครงสร้างพื้นฐานที่จำเป็น เช่น Vercel, Cloudflare และ Google OAuth เพื่อให้บริการเว็บไซต์ ความปลอดภัย และการยืนยันตัวตน โดยไม่ขายข้อมูลให้บุคคลที่สาม",
          "เราใช้ Resend ส่งอีเมลเกี่ยวกับบัญชีและประกาศของคุณ ได้แก่ อีเมลต้อนรับเมื่อสร้างบัญชี รหัสยืนยันเมื่อคุณตั้งหรือเปลี่ยนอีเมลรับการแจ้งเตือน ประกาศหมดอายุและต่ออายุได้อีก 3 วัน ประกาศถูกซ่อนเพื่อรอตรวจสอบ และประกาศถูกผู้ดูแลลบพร้อมเหตุผล เราไม่ส่งอีเมลโฆษณา Resend ได้รับเฉพาะอีเมลที่ใช้รับ ชื่อที่แสดง และเนื้อหาของอีเมลนั้น (เช่น ชื่อและราคาประกาศ หรือรหัสยืนยัน) ผู้ให้บริการในข้อนี้อาจประมวลผลข้อมูลนอกประเทศไทย",
        ],
      },
      {
        id: "deletion",
        heading: "6. การลบข้อมูล",
        paragraphs: [
          "เมื่อประกาศขายแล้ว ถูกลบ หรือพ้นช่วงผ่อนผัน 72 ชั่วโมง รูปสินค้าและช่องทางติดต่อของประกาศนั้นจะถูกลบถาวร เว้นแต่มีการระงับไว้เป็นหลักฐานตามกฎหมาย ข้อมูลประกาศที่เหลือถูกลบ 90 วันหลังประกาศสิ้นสุด ถ้ามีการแชร์ลิงก์ประกาศไปแล้ว แอปที่แชร์ เช่น LINE หรือ Facebook อาจเก็บรูปตัวอย่างลิงก์ไว้เอง เราลบได้เฉพาะสำเนาบนระบบของเรา",
          "ประกาศที่ขายแล้ว เราเก็บชื่อ ราคา และวันที่ขาย เป็นประวัติการขายในบัญชีของคุณ เห็นได้เฉพาะคุณ และเก็บไว้จนกว่าคุณจะลบเอง ที่หน้าประกาศของฉัน หรือลบบัญชี",
          "อีเมลสำหรับรับการแจ้งเตือนที่คุณตั้งไว้จะถูกลบเมื่อคุณกลับไปใช้อีเมล Google หรือลบบัญชี ส่วนอีเมลที่ยังไม่ได้ยืนยัน ระบบจะลบโดยอัตโนมัติในคืนถัดไปหลังรหัสหมดอายุ",
          "การแจ้งเตือนในเว็บเกี่ยวกับประกาศของคุณ และเวลาที่คุณอ่าน เราเก็บไว้ 90 วัน หลังจากนั้นระบบจะลบโดยอัตโนมัติในคืนถัดไป การแจ้งเตือนจะถูกลบก่อนนั้นถ้าข้อมูลประกาศนั้นถูกลบออกจากระบบ หรือเมื่อคุณลบบัญชี",
          "เมื่อคุณลบบัญชี ข้อมูลส่วนตัว รูปโปรไฟล์ ช่องทางติดต่อ ประวัติการขาย และประกาศที่แสดงอยู่จะถูกลบ ส่วนบันทึกการใช้งานจะคงไว้ตามระยะเวลาที่กฎหมายกำหนดและข้อมูลสำรองจะหมดอายุตามรอบภายใน 30 วัน",
        ],
      },
      {
        id: "rights",
        heading: "7. สิทธิ์ของคุณ",
        paragraphs: [
          "คุณมีสิทธิ์ขอเข้าถึง ดาวน์โหลดข้อมูลส่วนบุคคล (JSON) แก้ไขข้อมูล และลบบัญชีได้ด้วยตนเองในหน้าบัญชี รวมถึงสิทธิ์คัดค้านหรือร้องเรียนตาม PDPA",
        ],
      },
      {
        id: "security",
        heading: "8. ความปลอดภัยของข้อมูล",
        paragraphs: [
          "รูปภาพทุกไฟล์ถูกตรวจสอบและแปลงใหม่เพื่อลบข้อมูล EXIF และพิกัด GPS ก่อนเผยแพร่ เซสชันถูกเข้ารหัสแฮชและจำกัดอัตราการเข้าถึงเพื่อลดความเสี่ยงจากการเก็บกวาดข้อมูล",
        ],
      },
      {
        id: "cookies",
        heading: "9. คุกกี้",
        paragraphs: [
          "เราใช้เฉพาะคุกกี้ที่จำเป็นต่อการเข้าสู่ระบบและความปลอดภัย (__Host-session, __Host-signed-in, __Host-oauth) ไม่มีคุกกี้โฆษณาหรือการติดตามข้ามเว็บไซต์",
        ],
      },
      {
        id: "updates",
        heading: "10. การแก้ไขประกาศนี้",
        paragraphs: [
          "หากมีการแก้ไขประกาศความเป็นส่วนตัว เราจะแสดงรายการเปลี่ยนแปลงและขอให้ผู้ใช้รับทราบฉบับปรับปรุงก่อนใช้งานต่อ",
        ],
      },
      {
        id: "contact",
        heading: "11. ติดต่อเรา",
        paragraphs: [
          "หากมีคำถามเกี่ยวกับข้อมูลส่วนบุคคลหรือการใช้สิทธิ์ตาม PDPA โปรดติดต่อทีมผู้ดูแลตลาดหอ",
        ],
        contactLabel: "อีเมล",
      },
    ],
    crossLink: {
      icon: "file-text",
      href: "/legal/terms",
      title: "ข้อกำหนดการใช้งาน",
      description: "กติกาการลงประกาศ สินค้าต้องห้าม และการรายงาน",
    },
  },
  en: {
    title: "Privacy Notice",
    versionLabel: "Version 4 · 24 Dec 2026",
    versionLabelLong: "Version 4 · Effective 24 December 2026",
    summaryTitle: "Quick Summary",
    summaryPoints: [
      { icon: "user", text: "We collect only what is necessary: Google account identity, your listings, and required access logs." },
      { icon: "trash", text: "Listing photos and contact links are permanently deleted when a listing ends." },
      { icon: "file-text", text: "Access logs are retained for at least 90 days under Thailand's Computer Crime Act." },
      { icon: "download", text: "You can download your data or delete your account anytime from your Account page." },
      { icon: "eye", text: "We never sell data, show ads, or use tracking cookies." },
    ],
    summaryNote: "This summary is for convenience only. See the full Privacy Notice below.",
    sections: [
      {
        id: "controller",
        heading: "1. Data Controller",
        paragraphs: [
          "This Privacy Notice explains how Talad Hor collects, uses, and protects personal data in compliance with Thailand's Personal Data Protection Act (PDPA).",
        ],
      },
      {
        id: "data-collected",
        heading: "2. Data We Collect",
        paragraphs: [
          "Google sign-in identifiers (Google ID, email, derived short display name, Chula verification flag), optional profile settings, an optional notification email address if you set one, listing content and photos, seller contact links, on-site notifications about your listings and when you read them, and access/session logs.",
        ],
      },
      {
        id: "purposes",
        heading: "3. Purposes, Legal Bases & Retention",
        paragraphs: [
          "We process data for contract performance, legitimate interest (anti-fraud and abuse prevention), and legal obligations (minimum 90-day access log retention under the Computer Crime Act).",
          "Acknowledging this notice on first sign-in confirms notice receipt and is not bundled consent.",
        ],
      },
      {
        id: "visibility",
        heading: "4. Who Sees Your Data",
        paragraphs: [
          "Public visitors see only your short/custom seller name, uploaded avatar, and listing content—never your email or Google account photo. Contact links are shown only to signed-in users who actively request them.",
        ],
      },
      {
        id: "processors",
        heading: "5. Data Processors & Transfers",
        paragraphs: [
          "We rely on essential infrastructure providers (Vercel, Cloudflare, Google OAuth) strictly to deliver and secure the service.",
          "We use Resend to send service emails about your account and listings: a welcome email when your account is created, a verification code when you set or change your notification email, a listing that expired and can still be renewed for 3 days, a listing hidden for review, and a listing removed by a moderator with the reason. We send no marketing email. Resend receives only the recipient email address, your display name, and that email's content (such as the listing title and price, or the verification code). The providers in this section may process data outside Thailand.",
        ],
      },
      {
        id: "deletion",
        heading: "6. Data Deletion",
        paragraphs: [
          "Ended listings have their photos and contact links permanently deleted unless under a legal hold; the rest of the listing is deleted 90 days after it ends. If a listing link was shared, the app it was shared in (such as LINE or Facebook) may keep its own copy of the preview image; we can delete only the copies on our systems.",
          "For listings you marked sold, we keep the title, price and sold date as your sales history. Only you can see it, and it stays until you delete it on My listings or delete your account.",
          "A notification email address you set is deleted when you remove it (switch back to your Google email) or delete your account; an unconfirmed address is deleted by the next nightly cleanup after its verification code expires.",
          "We keep the on-site notifications about your listings, and when you read them, for 90 days, then delete them in the nightly cleanup. They are deleted sooner if the listing's data is removed from our systems or you delete your account.",
          "Account deletion removes personal profile fields, uploaded avatars, your sales history, and active listings immediately; backups age out within 30 days.",
        ],
      },
      {
        id: "rights",
        heading: "7. Your Rights",
        paragraphs: [
          "You may export your personal data in JSON format, update your profile, or permanently erase your account from the Account settings.",
        ],
      },
      {
        id: "security",
        heading: "8. Security",
        paragraphs: [
          "All uploaded photos are re-encoded server-side to strip EXIF and GPS metadata. Sessions are stored as cryptographic hashes with strict rate limits.",
        ],
      },
      {
        id: "cookies",
        heading: "9. Cookies",
        paragraphs: [
          "We use strictly necessary authentication cookies only (__Host-session, __Host-signed-in, __Host-oauth) and zero advertising or third-party tracking cookies.",
        ],
      },
      {
        id: "updates",
        heading: "10. Updates to This Notice",
        paragraphs: [
          "Material updates are summarized on screen and require acknowledgement before continued authenticated use.",
        ],
      },
      {
        id: "contact",
        heading: "11. Contact Us",
        paragraphs: [
          "Please reach out to the Talad Hor administration team with any privacy or PDPA requests.",
        ],
        contactLabel: "Email",
      },
    ],
    crossLink: {
      icon: "file-text",
      href: "/legal/terms",
      title: "Terms of Service",
      description: "Listing rules, prohibited items, reporting, and takedown procedures.",
    },
  },
};
