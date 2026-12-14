"use client";

import { useEffect } from "react";

export function ViewBeacon({ itemId }: { itemId: string }) {
  useEffect(() => {
    const url = `/api/items/${encodeURIComponent(itemId)}/views`;
    if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
      navigator.sendBeacon(url);
    } else {
      void fetch(url, { method: "POST", keepalive: true }).catch(() => {});
    }
  }, [itemId]);

  return null;
}
