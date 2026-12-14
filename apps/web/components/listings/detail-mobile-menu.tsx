"use client";

import { MoreHorizontal } from "lucide-react";
import { useState } from "react";
import { Sheet } from "@/components/ui/dialog";
import { ShareButton } from "./share-button";

export function DetailMobileMenu({
  item,
}: {
  item: { id: string; title: string; priceThb: number };
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="ตัวเลือกเพิ่มเติม"
        className="inline-flex h-10 w-10 items-center justify-center rounded-full text-text hover:bg-surface-muted cursor-pointer"
      >
        <MoreHorizontal className="h-5 w-5" />
      </button>

      <Sheet open={open} onClose={() => setOpen(false)} title="ตัวเลือกประกาศ">
        <div className="flex flex-col gap-2 pb-2">
          <ShareButton
            item={item}
            label="แชร์ประกาศ"
            variant="secondary"
            size="lg"
            fullWidth
            onAfterTrigger={() => setOpen(false)}
          />
        </div>
      </Sheet>
    </>
  );
}
