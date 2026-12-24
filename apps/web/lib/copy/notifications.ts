import type { NotificationItem } from "@chula-marketplace/shared";
import { removalReasonLabel } from "@/lib/copy/errors";
import { formatThaiDateTime } from "@/lib/format";
import { myListingsHrefForPhase } from "@/lib/seller-tab";

export interface NotificationCopy {
  title: string;
  detail: string | null;
  href: string;
}

/** Builds Thai display copy and target link from the listing's current phase. */
export function notificationCopy(n: NotificationItem): NotificationCopy {
  const href = myListingsHrefForPhase(n.itemPhase);

  switch (n.kind) {
    case "LISTING_EXPIRED":
      return {
        title: "ประกาศหมดอายุแล้ว",
        detail:
          n.itemPhase === "GRACE" && n.renewUntil
            ? `ต่ออายุได้ถึง ${formatThaiDateTime(n.renewUntil)}`
            : n.itemPhase === "LIVE"
              ? "ต่ออายุแล้ว"
              : null,
        href,
      };
    case "LISTING_HIDDEN":
      return {
        title: "ประกาศถูกซ่อนเพื่อรอตรวจสอบ",
        detail:
          n.itemPhase === "UNDER_REVIEW"
            ? "ผู้ซื้อจะไม่เห็นประกาศนี้จนกว่าการตรวจสอบจะเสร็จ"
            : null,
        href,
      };
    case "LISTING_RESTORED":
      return {
        title: "ตรวจสอบแล้ว ไม่พบการละเมิด",
        detail:
          n.itemPhase === "LIVE"
            ? "ประกาศกลับมาแสดงตามเดิม"
            : n.itemPhase === "GRACE" && n.renewUntil
              ? `ต่ออายุได้ถึง ${formatThaiDateTime(n.renewUntil)}`
              : null,
        href,
      };
    case "LISTING_REMOVED":
      return {
        title: "ประกาศถูกลบโดยผู้ดูแล",
        detail: n.removalReason ? `เหตุผล: ${removalReasonLabel(n.removalReason)}` : null,
        href,
      };
  }
}
