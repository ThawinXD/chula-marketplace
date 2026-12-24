import type { NotificationItem } from "@chula-marketplace/shared";
import { describe, expect, it } from "vitest";
import { formatThaiDateTime } from "@/lib/format";
import { notificationCopy } from "./notifications";

const RENEW_UNTIL = "2026-12-27T07:30:00.000Z";

function notice(overrides: Partial<NotificationItem> = {}): NotificationItem {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    kind: "LISTING_EXPIRED",
    itemId: "22222222-2222-4222-8222-222222222222",
    itemTitle: "หนังสือแคลคูลัส 1 พร้อมเฉลย",
    itemPhase: "GRACE",
    renewUntil: RENEW_UNTIL,
    removalReason: null,
    createdAt: "2026-12-24T10:00:00.000Z",
    read: false,
    ...overrides,
  };
}

describe("notificationCopy", () => {
  it("maps LISTING_EXPIRED for GRACE, LIVE, and other phases", () => {
    expect(notificationCopy(notice({ kind: "LISTING_EXPIRED", itemPhase: "GRACE", renewUntil: RENEW_UNTIL }))).toEqual({
      title: "ประกาศหมดอายุแล้ว",
      detail: `ต่ออายุได้ถึง ${formatThaiDateTime(RENEW_UNTIL)}`,
      href: "/me/listings?tab=expired",
    });

    expect(notificationCopy(notice({ kind: "LISTING_EXPIRED", itemPhase: "LIVE", renewUntil: null }))).toEqual({
      title: "ประกาศหมดอายุแล้ว",
      detail: "ต่ออายุแล้ว",
      href: "/me/listings?tab=live",
    });

    expect(notificationCopy(notice({ kind: "LISTING_EXPIRED", itemPhase: "ENDED", renewUntil: null }))).toEqual({
      title: "ประกาศหมดอายุแล้ว",
      detail: null,
      href: "/me/listings?tab=ended",
    });

    expect(notificationCopy(notice({ kind: "LISTING_EXPIRED", itemPhase: "DUE_FOR_PURGE", renewUntil: null }))).toEqual({
      title: "ประกาศหมดอายุแล้ว",
      detail: null,
      href: "/me/listings?tab=expired",
    });

    expect(notificationCopy(notice({ kind: "LISTING_EXPIRED", itemPhase: "UNDER_REVIEW", renewUntil: null }))).toEqual({
      title: "ประกาศหมดอายุแล้ว",
      detail: null,
      href: "/me/listings?tab=live",
    });
  });

  it("maps LISTING_HIDDEN for UNDER_REVIEW and other phases", () => {
    expect(notificationCopy(notice({ kind: "LISTING_HIDDEN", itemPhase: "UNDER_REVIEW", renewUntil: null }))).toEqual({
      title: "ประกาศถูกซ่อนเพื่อรอตรวจสอบ",
      detail: "ผู้ซื้อจะไม่เห็นประกาศนี้จนกว่าการตรวจสอบจะเสร็จ",
      href: "/me/listings?tab=live",
    });

    expect(notificationCopy(notice({ kind: "LISTING_HIDDEN", itemPhase: "LIVE", renewUntil: null }))).toEqual({
      title: "ประกาศถูกซ่อนเพื่อรอตรวจสอบ",
      detail: null,
      href: "/me/listings?tab=live",
    });

    expect(notificationCopy(notice({ kind: "LISTING_HIDDEN", itemPhase: "ENDED", renewUntil: null }))).toEqual({
      title: "ประกาศถูกซ่อนเพื่อรอตรวจสอบ",
      detail: null,
      href: "/me/listings?tab=ended",
    });
  });

  it("maps LISTING_RESTORED for LIVE, GRACE, and other phases", () => {
    expect(notificationCopy(notice({ kind: "LISTING_RESTORED", itemPhase: "LIVE", renewUntil: null }))).toEqual({
      title: "ตรวจสอบแล้ว ไม่พบการละเมิด",
      detail: "ประกาศกลับมาแสดงตามเดิม",
      href: "/me/listings?tab=live",
    });

    expect(notificationCopy(notice({ kind: "LISTING_RESTORED", itemPhase: "GRACE", renewUntil: RENEW_UNTIL }))).toEqual({
      title: "ตรวจสอบแล้ว ไม่พบการละเมิด",
      detail: `ต่ออายุได้ถึง ${formatThaiDateTime(RENEW_UNTIL)}`,
      href: "/me/listings?tab=expired",
    });

    expect(notificationCopy(notice({ kind: "LISTING_RESTORED", itemPhase: "ENDED", renewUntil: null }))).toEqual({
      title: "ตรวจสอบแล้ว ไม่พบการละเมิด",
      detail: null,
      href: "/me/listings?tab=ended",
    });
  });

  it("maps LISTING_REMOVED with the removal reason label without prefix", () => {
    expect(
      notificationCopy(
        notice({
          kind: "LISTING_REMOVED",
          itemPhase: "ENDED",
          renewUntil: null,
          removalReason: "PROHIBITED_ITEM",
        }),
      ),
    ).toEqual({
      title: "ประกาศถูกลบโดยผู้ดูแล",
      detail: "เหตุผล: สินค้าต้องห้าม",
      href: "/me/listings?tab=ended",
    });

    expect(
      notificationCopy(
        notice({
          kind: "LISTING_REMOVED",
          itemPhase: "ENDED",
          renewUntil: null,
          removalReason: "LEGAL_TAKEDOWN",
        }),
      ),
    ).toEqual({
      title: "ประกาศถูกลบโดยผู้ดูแล",
      detail: "เหตุผล: ถูกลบตามคำขอลบเนื้อหา",
      href: "/me/listings?tab=ended",
    });

    expect(
      notificationCopy(
        notice({
          kind: "LISTING_REMOVED",
          itemPhase: "ENDED",
          renewUntil: null,
          removalReason: null,
        }),
      ),
    ).toEqual({
      title: "ประกาศถูกลบโดยผู้ดูแล",
      detail: null,
      href: "/me/listings?tab=ended",
    });
  });
});
