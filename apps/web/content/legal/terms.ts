/** Icon shown beside a summary point or on the cross-link card. */
export type LegalIcon =
  | "user"
  | "tag"
  | "info"
  | "ban"
  | "clock"
  | "trash"
  | "file-text"
  | "download"
  | "eye"
  | "shield-check";

/** A paragraph, or a bulleted list of items. */
export type LegalBlock = string | { items: string[] };

export interface LegalSection {
  id: string;
  heading: string;
  paragraphs: LegalBlock[];
  /**
   * Label shown before the public contact email (NEXT_PUBLIC_CONTACT_EMAIL) after the paragraphs,
   * e.g. "อีเมล". Omitted, or no address configured: no contact line.
   */
  contactLabel?: string;
}

export interface LegalContent {
  title: string;
  /** Short form, shown on mobile, e.g. "ฉบับที่ 1 · 28 ธ.ค. 2569". */
  versionLabel: string;
  /** Long form with the effective date, shown on desktop. */
  versionLabelLong: string;
  summaryTitle: string;
  summaryPoints: { icon: LegalIcon; text: string }[];
  summaryNote: string;
  sections: LegalSection[];
  crossLink: {
    icon: LegalIcon;
    href: string;
    title: string;
    description: string;
  };
}

export const TERMS_CONTENT: Record<"th" | "en", LegalContent> = {
  th: {
    title: "ข้อกำหนดการใช้งาน",
    versionLabel: "ฉบับที่ 1 · 28 ธ.ค. 2569",
    versionLabelLong: "ฉบับที่ 1 · มีผลตั้งแต่วันที่ 28 ธันวาคม 2569",
    summaryTitle: "สรุปสั้น ๆ",
    summaryPoints: [
      { icon: "info", text: "ตลาดหอเป็นเพียงพื้นที่ลงประกาศซื้อขายของมือสองสำหรับนิสิตหอพักจุฬาฯ เราไม่รับชำระเงินและไม่เป็นตัวกลางในการซื้อขาย" },
      { icon: "clock", text: "ประกาศแต่ละรายการแสดงผล 14 วัน และต่ออายุได้ภายใน 72 ชั่วโมงหลังหมดอายุ" },
      { icon: "ban", text: "ผู้ลงประกาศต้องใช้ข้อมูลจริง ห้ามลงสินค้าผิดกฎหมายหรือสินค้าต้องห้าม" },
      { icon: "tag", text: "เมื่อประกาศครบจำนวนสูงสุดที่ระบบกำหนด (แสดงที่หน้าลงขาย) ต้องปิดประกาศเดิมก่อนลงเพิ่ม" },
    ],
    summaryNote: "สรุปนี้ช่วยให้อ่านเร็วขึ้นเท่านั้น รายละเอียดครบถ้วนอยู่ในข้อความเต็มด้านล่าง",
    sections: [
      {
        id: "scope",
        heading: "1. ขอบเขตและการยอมรับ",
        paragraphs: [
          "ข้อกำหนดนี้ใช้กับการใช้งาน ตลาดหอ ซึ่งเป็นพื้นที่ลงประกาศซื้อขายของมือสองสำหรับนิสิตที่พักในหอพักจุฬาลงกรณ์มหาวิทยาลัย",
          "เมื่อเข้าสู่ระบบครั้งแรก เราจะขอให้คุณรับทราบข้อกำหนดนี้และประกาศความเป็นส่วนตัวก่อนใช้งานต่อ",
        ],
      },
      {
        id: "eligibility",
        heading: "2. ใครใช้บริการได้บ้าง",
        paragraphs: [
          "ผู้เยี่ยมชมทั่วไปสามารถค้นหาและดูประกาศได้โดยไม่ต้องเข้าสู่ระบบ การลงขาย ดูช่องทางติดต่อ และรายงานประกาศต้องเข้าสู่ระบบด้วยบัญชี Google",
          "บัญชีที่ลงชื่อเข้าใช้ด้วยอีเมล @student.chula.ac.th จะได้รับป้าย “นิสิตจุฬาฯ ยืนยันแล้ว”",
        ],
      },
      {
        id: "role",
        heading: "3. สิ่งที่เราทำ และไม่ได้ทำ",
        paragraphs: [
          "ตลาดหอเป็นเพียงพื้นที่เผยแพร่ประกาศและส่งต่อช่องทางติดต่อระหว่างผู้ซื้อและผู้ขาย เราไม่รับฝากเงิน ไม่รับชำระเงิน ไม่จัดส่งสินค้า และไม่รับประกันคุณภาพสินค้า",
          "ผู้ซื้อและผู้ขายควรตรวจสอบสินค้าและนัดรับในพื้นที่ส่วนกลางของหอพักก่อนชำระเงินทุกครั้ง",
        ],
      },
      {
        id: "listing-rules",
        heading: "4. กติกาการลงประกาศ",
        paragraphs: [
          "ผู้ขายสามารถลงประกาศที่แสดงอยู่พร้อมกันได้ไม่เกินจำนวนที่ระบบกำหนดซึ่งแสดงไว้ที่หน้าลงขาย หากมีการปรับลดจำนวนสูงสุด ประกาศที่แสดงอยู่แล้วจะไม่ถูกปิดโดยอัตโนมัติ",
          "แต่ละประกาศแสดงผล 14 วัน เมื่อหมดอายุจะมีช่วงผ่อนผัน 72 ชั่วโมงสำหรับต่ออายุ หากไม่ต่ออายุ รูปภาพและช่องทางติดต่อของประกาศจะถูกลบถาวร ถ้ามีการแชร์ลิงก์ประกาศไปแล้ว แอปที่แชร์ เช่น LINE หรือ Facebook อาจเก็บรูปตัวอย่างลิงก์ไว้เอง เราลบได้เฉพาะสำเนาบนระบบของเรา",
        ],
      },
      {
        id: "prohibited",
        heading: "5. สินค้าต้องห้าม",
        paragraphs: [
          "ห้ามลงประกาศขาย",
          {
            items: [
              "สินค้าผิดกฎหมาย",
              "อาวุธ",
              "ยาเสพติด",
              "สุรา",
              "บุหรี่",
              "บุหรี่ไฟฟ้า",
              "ยาควบคุม",
              "สินค้าละเมิดลิขสิทธิ์",
              "บัญชีออนไลน์",
              "ตั๋วหรือสิทธิ์ที่ห้ามโอนต่อ",
              "สิ่งของที่ขัดต่อระเบียบหอพัก",
            ],
          },
        ],
      },
      {
        id: "conduct",
        heading: "6. สิ่งที่ห้ามทำ",
        paragraphs: [
          "ห้ามฉ้อโกง หลอกลวง ใส่ช่องทางติดต่อของบุคคลอื่นโดยไม่ได้รับอนุญาต ส่งสแปม ลงประกาศซ้ำเพื่อดันโพสต์ หรือเก็บกวาดข้อมูลช่องทางติดต่อของผู้ขายด้วยระบบอัตโนมัติ",
        ],
      },
      {
        id: "moderation",
        heading: "7. การรายงาน และการตรวจสอบ",
        paragraphs: [
          "ผู้ใช้ที่เข้าสู่ระบบสามารถรายงานประกาศที่เข้าข่ายผิดข้อกำหนดได้ ประกาศที่ได้รับรายงานตามเกณฑ์จะถูกซ่อนชั่วคราวเพื่อให้ผู้ดูแลตรวจสอบ และผู้ดูแลสามารถคืนสถานะหรือลบประกาศได้",
        ],
      },
      {
        id: "takedown",
        heading: "8. แจ้งลบเนื้อหา",
        paragraphs: [
          "หากพบเนื้อหาที่ละเมิดสิทธิ์ ละเมิดข้อมูลส่วนบุคคล หรือขัดต่อกฎหมาย สามารถส่งคำขอลบเนื้อหาพร้อมระบุลิงก์ประกาศ เหตุผล และเอกสารอ้างอิงที่เกี่ยวข้องถึงทีมผู้ดูแลผ่านช่องทางติดต่อด้านล่าง",
          "เราจะบันทึกคำขอ ตรวจสอบ และดำเนินการลบหรือตอบกลับตามขั้นตอนที่กฎหมายกำหนดโดยไม่เปิดเผยข้อมูลส่วนบุคคลของผู้แจ้งต่อสาธารณะ",
        ],
        contactLabel: "ส่งคำขอได้ที่อีเมล",
      },
      {
        id: "suspension",
        heading: "9. การระงับบัญชี และการลบบัญชี",
        paragraphs: [
          "เราขอสงวนสิทธิ์ในการรีเซ็ตชื่อหรือรูปโปรไฟล์ที่ฝ่าฝืนข้อกำหนด ลบประกาศ หรือระงับบัญชีที่กระทำผิดร้ายแรงหรือกระทำผิดซ้ำ",
          "ผู้ใช้สามารถลบบัญชีของตนเองได้ตลอดเวลาในหน้าข้อมูลและความเป็นส่วนตัว",
        ],
      },
      {
        id: "liability",
        heading: "10. ข้อจำกัดความรับผิด",
        paragraphs: [
          "เราไม่รับผิดชอบต่อความเสียหาย ข้อพิพาท หรือความสูญเสียที่เกิดจากการซื้อขายนอกแพลตฟอร์มระหว่างผู้ใช้ รวมถึงเหตุขัดข้องชั่วคราวของระบบหรือเครือข่าย",
        ],
      },
      {
        id: "changes",
        heading: "11. การแก้ไขข้อกำหนด",
        paragraphs: [
          "หากมีการปรับปรุงข้อกำหนดในสาระสำคัญ เราจะแจ้งรายการสิ่งที่เปลี่ยนแปลงและขอให้ผู้ใช้รับทราบฉบับใหม่เมื่อใช้งานครั้งถัดไป",
        ],
      },
      {
        id: "law",
        heading: "12. กฎหมายที่ใช้ และการติดต่อ",
        paragraphs: [
          "ข้อกำหนดนี้อยู่ภายใต้กฎหมายแห่งราชอาณาจักรไทย หากมีคำถามหรือต้องการแจ้งลบเนื้อหา โปรดติดต่อทีมผู้ดูแลตลาดหอ",
        ],
        contactLabel: "อีเมล",
      },
    ],
    crossLink: {
      icon: "shield-check",
      href: "/legal/privacy",
      title: "ประกาศความเป็นส่วนตัว",
      description: "เราเก็บข้อมูลอะไร เก็บนานแค่ไหน และคุณใช้สิทธิ์ของคุณได้อย่างไร",
    },
  },
  en: {
    title: "Terms of Service",
    versionLabel: "Version 1 · 28 Dec 2026",
    versionLabelLong: "Version 1 · Effective 28 December 2026",
    summaryTitle: "Quick Summary",
    summaryPoints: [
      { icon: "info", text: "Talad Hor is a listing board for Chulalongkorn University dorm students. We do not process payments or act as an intermediary." },
      { icon: "clock", text: "Each listing stays live for 14 days with a 72-hour grace window to renew before photos and contact links are permanently deleted." },
      { icon: "ban", text: "Listings must be accurate and lawful; prohibited items and scams are strictly banned." },
      { icon: "tag", text: "Active listings per seller are capped at the system limit shown on the sell page." },
    ],
    summaryNote: "This summary is for convenience only. Please read the full terms below.",
    sections: [
      {
        id: "scope",
        heading: "1. Scope & Acceptance",
        paragraphs: [
          "These Terms govern use of Talad Hor, a secondhand listing board for students living in Chulalongkorn University dormitories.",
          "On your first sign-in, we ask you to acknowledge these Terms and our Privacy Notice before continuing.",
        ],
      },
      {
        id: "eligibility",
        heading: "2. Eligibility",
        paragraphs: [
          "Anyone may browse listings without signing in. Posting listings, revealing contact links, and filing reports require signing in with a Google account.",
          "Accounts using @student.chula.ac.th receive the verified Chula student badge.",
        ],
      },
      {
        id: "role",
        heading: "3. Our Role",
        paragraphs: [
          "Talad Hor only hosts listings and shares seller-provided contact links. Payments, meetups, and delivery take place off-platform at your own discretion.",
        ],
      },
      {
        id: "listing-rules",
        heading: "4. Listing Rules",
        paragraphs: [
          "Each seller may have up to the active listing limit shown on the sell page. Lowering the limit never closes existing live listings.",
          "Listings stay live for 14 days, followed by a 72-hour renewal grace period before photos and contact links are permanently deleted. If a listing link was shared, the app it was shared in (such as LINE or Facebook) may keep its own copy of the preview image; we can delete only the copies on our systems.",
        ],
      },
      {
        id: "prohibited",
        heading: "5. Prohibited Items",
        paragraphs: [
          "Illegal goods, weapons, drugs, alcohol, tobacco/vapes, controlled medicines, counterfeit goods, non-transferable passes, and items barred by dorm regulations are prohibited.",
        ],
      },
      {
        id: "conduct",
        heading: "6. Prohibited Conduct",
        paragraphs: [
          "Scams, impersonation, posting someone else's contact links without permission, spam, duplicate flooding, and automated scraping are prohibited.",
        ],
      },
      {
        id: "moderation",
        heading: "7. Reporting & Moderation",
        paragraphs: [
          "Signed-in users may report suspected violations. Listings meeting the review threshold are automatically hidden pending moderator review.",
        ],
      },
      {
        id: "takedown",
        heading: "8. Notice & Takedown",
        paragraphs: [
          "To request removal of unlawful, infringing, or privacy-violating content, contact the platform administrators with the listing URL, grounds, and supporting reference.",
        ],
        contactLabel: "Send notices to",
      },
      {
        id: "suspension",
        heading: "9. Suspension & Account Deletion",
        paragraphs: [
          "Moderators may reset non-compliant profiles, remove listings, or suspend accounts for severe or repeated violations. You may permanently delete your account at any time.",
        ],
      },
      {
        id: "liability",
        heading: "10. Limitation of Liability",
        paragraphs: [
          "We are not liable for off-platform transaction disputes, item quality, or temporary service outages.",
        ],
      },
      {
        id: "changes",
        heading: "11. Changes to Terms",
        paragraphs: [
          "When material updates are made, we present a summary of changes and ask you to acknowledge the new version before continuing.",
        ],
      },
      {
        id: "law",
        heading: "12. Governing Law & Contact",
        paragraphs: [
          "These Terms are governed by the laws of Thailand. Please contact the Talad Hor administration team for questions or takedown notices.",
        ],
        contactLabel: "Email",
      },
    ],
    crossLink: {
      icon: "shield-check",
      href: "/legal/privacy",
      title: "Privacy Notice",
      description: "What data we collect, how long we keep it, and how to exercise your PDPA rights.",
    },
  },
};
