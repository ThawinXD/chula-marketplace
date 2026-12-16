"use client";

import { useId, useRef, type ReactNode } from "react";
import { useOverlayLock } from "@/components/ui/dialog";

export type PromptSheetTone = "primary" | "danger" | "warning" | "success" | "info";

const TONE_CLASSES: Record<PromptSheetTone, string> = {
  primary: "bg-primary-soft text-primary",
  danger: "bg-danger-soft text-danger",
  warning: "bg-warning-soft text-warning",
  success: "bg-success-soft text-success",
  info: "bg-info-soft text-info",
};

export interface PromptSheetProps {
  open: boolean;
  onClose: () => void;
  icon: ReactNode;
  tone: PromptSheetTone;
  title: string;
  description: ReactNode;
  /** Buttons and anything else under the description, stacked full width. */
  children: ReactNode;
}

/**
 * A short, centred prompt: an icon in a soft circle, a title, a line of text and full-width
 * buttons. A bottom sheet on mobile and a centred modal on desktop, with no close button
 * (the last button, the scrim and Escape close it).
 */
export function PromptSheet({
  open,
  onClose,
  icon,
  tone,
  title,
  description,
  children,
}: PromptSheetProps) {
  const titleId = useId();
  const descId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  useOverlayLock(open, true, onClose, panelRef);
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-scrim md:items-center md:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={descId}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className="flex max-h-[88dvh] w-full flex-col items-center gap-3.5 overflow-y-auto rounded-t-[20px] bg-surface px-6 pt-2.5 pb-[max(2rem,env(safe-area-inset-bottom))] text-center shadow-xl focus:outline-none md:max-w-[440px] md:rounded-[20px] md:border md:border-border md:pt-7 md:pb-7"
      >
        <span className="h-1 w-9 shrink-0 rounded-full bg-border md:hidden" aria-hidden="true" />
        <div
          aria-hidden="true"
          className={[
            "mt-1 flex h-14 w-14 shrink-0 items-center justify-center rounded-full md:mt-0",
            TONE_CLASSES[tone],
          ].join(" ")}
        >
          {icon}
        </div>
        <h2 id={titleId} className="text-[20px] leading-[30px] font-semibold text-text">
          {title}
        </h2>
        <div id={descId} className="text-[15px] leading-[24px] text-text-muted">
          {description}
        </div>
        <div className="flex w-full flex-col gap-3.5">{children}</div>
      </div>
    </div>
  );
}
