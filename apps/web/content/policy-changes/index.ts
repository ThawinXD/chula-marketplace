export type PolicyChangeIcon = "grid" | "message" | "share" | "shield" | "clock" | "lock";
export type PolicyChangeTone = "success" | "info" | "primary";

export interface PolicyChangeItem {
  title: string;
  description: string;
  icon: PolicyChangeIcon;
  tone: PolicyChangeTone;
}

export interface PolicyChangeSummary {
  version: string;
  dateLabel: string;
  changes: readonly PolicyChangeItem[];
}

export const POLICY_CHANGES_BY_VERSION: Readonly<Record<string, PolicyChangeSummary>> = {
  "2026-12-24": {
    version: "2026-12-24",
    dateLabel: "24 ธ.ค. 2569",
    changes: [
      {
        title: "ตั้งอีเมลรับการแจ้งเตือนเองได้",
        description:
          "เลือกอีเมลอื่นมารับอีเมลแจ้งเตือนประกาศแทนอีเมล Google ได้ โดยส่งรหัสยืนยันผ่าน Resend และลบออกเมื่อคุณยกเลิกหรือลบบัญชี",
        icon: "message",
        tone: "info",
      },
    ],
  },
  "2026-12-19": {
    version: "2026-12-19",
    dateLabel: "19 ธ.ค. 2569",
    changes: [
      {
        title: "ลิงก์ประกาศที่แชร์แสดงรูปสินค้า",
        description: "เมื่อแชร์ลิงก์ใน LINE หรือ Facebook ตัวอย่างลิงก์จะแสดงรูปแรกของประกาศพร้อมชื่อและราคา",
        icon: "share",
        tone: "info",
      },
      {
        title: "แอปที่แชร์อาจเก็บรูปตัวอย่างไว้เอง",
        description: "เมื่อประกาศสิ้นสุด เราลบรูปบนระบบของเรา แต่ลบสำเนาที่แอปอื่นเก็บจากลิงก์ที่แชร์ไปแล้วไม่ได้",
        icon: "shield",
        tone: "primary",
      },
    ],
  },
  "2026-12-17": {
    version: "2026-12-17",
    dateLabel: "17 ธ.ค. 2569",
    changes: [
      {
        title: "อีเมลเกี่ยวกับบัญชีและประกาศส่งผ่าน Resend",
        description: "อีเมลต้อนรับ แจ้งประกาศหมดอายุ ถูกซ่อน หรือถูกลบ Resend ได้รับเฉพาะอีเมล ชื่อที่แสดง และเนื้อหาอีเมลนั้น",
        icon: "message",
        tone: "info",
      },
      {
        title: "ประวัติการขายเก็บไว้จนกว่าคุณจะลบ",
        description: "ชื่อ ราคา และวันที่ขายของประกาศที่ขายแล้ว เห็นได้เฉพาะคุณ ลบได้ทุกเมื่อที่หน้าประกาศของฉัน",
        icon: "clock",
        tone: "primary",
      },
    ],
  },
  "2026-12": {
    version: "2026-12",
    dateLabel: "4 ธ.ค. 2569",
    changes: [
      {
        title: "กำหนดข้อตกลงการใช้งานฉบับเริ่มต้นสำหรับตลาดหอ",
        description: "ซื้อขายกันเองในหอพักจุฬาฯ โดยไม่รับชำระเงินและไม่คิดค่าธรรมเนียม",
        icon: "shield",
        tone: "success",
      },
      {
        title: "ระบุระยะเวลาเก็บข้อมูลและรูปสินค้าอย่างชัดเจน",
        description: "รูปสินค้าและช่องทางติดต่อลบถาวรเมื่อประกาศสิ้นสุด บันทึกการใช้งานเก็บตามกฎหมาย",
        icon: "clock",
        tone: "info",
      },
    ],
  },
};

/**
 * The change notes to show for a pair of policy versions: those of the newer one. Versions are
 * dates ("2026-12", "2026-12-17"), so the later one sorts last; a change to either document gets
 * a new version and its own entry above.
 */
export function latestPolicyVersion(versions: { tos: string | null; privacy: string | null }): string | null {
  const known = [versions.tos, versions.privacy].filter((v): v is string => Boolean(v));
  return known.length === 0 ? null : known.reduce((a, b) => (b > a ? b : a));
}

export function getPolicyChanges(version: string): PolicyChangeSummary {
  return (
    POLICY_CHANGES_BY_VERSION[version] ?? {
      version,
      dateLabel: version,
      changes: [
        {
          title: "ปรับปรุงข้อกำหนดการใช้งานและประกาศความเป็นส่วนตัว",
          description: "อัปเดตเอกสารข้อตกลงเป็นฉบับล่าสุดเพื่อความชัดเจนในการใช้งาน",
          icon: "shield",
          tone: "success",
        },
      ],
    }
  );
}
