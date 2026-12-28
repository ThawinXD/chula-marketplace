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
  "2026-12-28": {
    version: "2026-12-28",
    dateLabel: "28 ธ.ค. 2569",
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
 * dates ("2026-12-28"), so the later one sorts last; a change to either document gets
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
