"use client";

import { Share2 } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { formatPriceThb } from "@/lib/format";
import { PUBLIC_ENV } from "@/lib/public-env";

export interface ShareButtonProps {
  item: { id: string; title: string; priceThb: number };
  label?: string;
  variant?: "secondary" | "ghost" | "primary";
  size?: "sm" | "lg";
  fullWidth?: boolean;
  className?: string;
  onAfterTrigger?: () => void;
}

export function useShareListing(
  item: { id: string; title: string; priceThb: number },
  onAfterTrigger?: () => void,
) {
  const { showToast } = useToast();
  const [fallbackOpen, setFallbackOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const canonicalUrl = `${PUBLIC_ENV.webBaseUrl}/items/${item.id}`;

  async function handleShare() {
    onAfterTrigger?.();
    const shareData = {
      title: item.title,
      text: `${item.title} ${formatPriceThb(item.priceThb)}`,
      url: canonicalUrl,
    };

    if (
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function" &&
      (navigator.canShare?.(shareData) ?? true)
    ) {
      try {
        await navigator.share(shareData);
        return;
      } catch (err) {
        if ((err as DOMException)?.name === "AbortError") {
          return;
        }
      }
    }

    try {
      await navigator.clipboard.writeText(canonicalUrl);
      showToast("คัดลอกลิงก์แล้ว");
      return;
    } catch {
      setFallbackOpen(true);
    }
  }

  async function handleDialogCopy() {
    inputRef.current?.select();
    try {
      await navigator.clipboard.writeText(canonicalUrl);
      setFallbackOpen(false);
      showToast("คัดลอกลิงก์แล้ว");
    } catch {
      // Leave text selected so the user can press Ctrl+C / Cmd+C
    }
  }

  const shareFallbackDialog = (
    <Dialog
      open={fallbackOpen}
      onClose={() => setFallbackOpen(false)}
      title="คัดลอกลิงก์ประกาศ"
    >
      <p className="text-[14px] leading-[22px] text-text-muted md:text-[15px] md:leading-[22px]">
        คัดลอกลิงก์ด้านล่างเพื่อแชร์ประกาศนี้
      </p>
      <div className="mt-3 flex gap-2">
        <input
          ref={inputRef}
          type="text"
          readOnly
          value={canonicalUrl}
          onFocus={(e) => e.currentTarget.select()}
          className="h-11 flex-1 rounded-[12px] border border-border bg-surface-muted px-3 text-[13px] text-text focus:outline-none md:text-[15px]"
        />
        <Button variant="primary" size="sm" onClick={() => void handleDialogCopy()}>
          คัดลอก
        </Button>
      </div>
    </Dialog>
  );

  return { handleShare, shareFallbackDialog };
}

/**
 * Browser-only listing share control:
 * 1. Uses navigator.share when available (OS share sheet)
 * 2. Falls back to navigator.clipboard.writeText + 3s toast
 * 3. Falls back to a selectable URL dialog when clipboard access is blocked
 */
export function ShareButton({
  item,
  label = "แชร์",
  variant = "secondary",
  size = "sm",
  fullWidth = false,
  className = "",
  onAfterTrigger,
}: ShareButtonProps) {
  const { handleShare, shareFallbackDialog } = useShareListing(item, onAfterTrigger);

  return (
    <>
      <Button
        variant={variant}
        size={size}
        fullWidth={fullWidth}
        className={className}
        onClick={() => void handleShare()}
      >
        <Share2 className="h-[18px] w-[18px]" aria-hidden="true" />
        <span>{label}</span>
      </Button>
      {shareFallbackDialog}
    </>
  );
}
