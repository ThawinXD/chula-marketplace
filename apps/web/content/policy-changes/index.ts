export interface PolicyChangeSummary {
  version: string;
  dateLabel: string;
  changes: string[];
}

export const POLICY_CHANGES_BY_VERSION: Readonly<Record<string, PolicyChangeSummary>> = {
  "2026-12": {
    version: "2026-12",
    dateLabel: "4 ธ.ค. 2569",
    changes: [
      "ปรับปรุงข้อกำหนดการใช้งานและประกาศความเป็นส่วนตัวฉบับเริ่มต้นสำหรับตลาดหอ",
      "ระบุระยะเวลาเก็บข้อมูลประกาศ รูปสินค้า ช่องทางติดต่อ และบันทึกการใช้งานอย่างชัดเจน",
    ],
  },
};

export function getPolicyChanges(version: string): PolicyChangeSummary {
  return (
    POLICY_CHANGES_BY_VERSION[version] ?? {
      version,
      dateLabel: version,
      changes: ["อัปเดตข้อกำหนดการใช้งานและประกาศความเป็นส่วนตัวเป็นฉบับล่าสุด"],
    }
  );
}
