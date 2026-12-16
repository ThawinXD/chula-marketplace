import type { Quota } from "@chula-marketplace/shared";

/** The line under the counter: how many more listings fit, or what frees a slot. */
export function quotaHintThai(quota: Quota): string {
  if (quota.live > quota.max) {
    // The limit was lowered below what the seller already has live.
    return `ลงใหม่หรือต่ออายุได้เมื่อเหลือน้อยกว่า ${quota.max} รายการ`;
  }
  if (quota.live === quota.max) {
    return "ลงเพิ่มได้เมื่อปิด หรือหมดอายุอย่างน้อย 1 รายการ";
  }
  if (quota.live === 0) {
    return `ลงขายได้อีก ${quota.max} รายการ`;
  }
  return `ลงขายเพิ่มได้อีก ${quota.max - quota.live} รายการ`;
}

export interface QuotaCardProps {
  quota: Quota;
  /**
   * "responsive": stacked on mobile; on desktop one row with the text on the left, the bar in the
   * middle and the counter on the right (My listings). "stacked": stacked on every size.
   */
  layout?: "responsive" | "stacked";
  className?: string;
}

/** "ประกาศที่แสดงอยู่ n / max" with a progress bar; amber once the seller is at or over the limit. */
export function QuotaCard({ quota, layout = "responsive", className = "" }: QuotaCardProps) {
  const full = quota.live >= quota.max;
  const ratio = quota.max > 0 ? Math.min(1, quota.live / quota.max) : 1;
  const wide = layout === "responsive";

  return (
    <section
      aria-label="จำนวนประกาศที่แสดงอยู่"
      className={[
        "grid grid-cols-[minmax(0,1fr)_auto] gap-y-2 rounded-[14px] border border-border bg-surface px-4 py-3.5",
        wide
          ? "md:grid-cols-[auto_minmax(0,1fr)_auto] md:gap-x-6 md:gap-y-0.5 md:rounded-[16px] md:px-5 md:py-4"
          : "",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <p className="col-start-1 row-start-1 text-[15px] leading-[24px] font-medium text-text">
        ประกาศที่แสดงอยู่
      </p>
      <p
        className={[
          "col-start-2 row-start-1 text-[16px] leading-[24px] font-bold",
          wide
            ? "md:col-start-3 md:row-span-2 md:self-center md:text-[20px] md:leading-[30px] md:font-semibold"
            : "",
          full ? "text-warning" : "text-primary",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        {quota.live} / {quota.max}
      </p>
      <div
        aria-hidden="true"
        className={[
          "col-span-2 row-start-2 h-2 overflow-hidden rounded-full bg-surface-muted",
          wide ? "md:col-span-1 md:col-start-2 md:row-start-1 md:row-span-2 md:self-center" : "",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        <div
          className={["h-full rounded-full", full ? "bg-warning" : "bg-primary"].join(" ")}
          style={{ width: `${ratio * 100}%` }}
        />
      </div>
      <p
        className={[
          "col-span-2 row-start-3 text-[12px] leading-[18px] text-text-muted md:text-[15px] md:leading-[22px]",
          wide ? "md:col-span-1 md:col-start-1 md:row-start-2" : "",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        {quotaHintThai(quota)}
      </p>
    </section>
  );
}
