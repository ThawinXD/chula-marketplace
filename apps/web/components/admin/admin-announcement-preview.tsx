import type { AnnouncementTone } from "@chula-marketplace/shared";
import { AlertTriangle, Megaphone, X } from "lucide-react";

/**
 * Non-interactive copy of the site's under-header announcement banner
 * (`components/layout/site-banner.tsx`): tinted fill, tinted icon, dark regular text, an
 * underlined "อ่านเพิ่มเติม" and a close mark when users may dismiss it.
 */
export function AdminAnnouncementPreview({
  tone,
  message,
  hasLink,
  dismissible,
  className = "",
}: {
  tone: AnnouncementTone;
  message: string;
  hasLink: boolean;
  dismissible: boolean;
  className?: string;
}) {
  const isWarning = tone === "WARNING";
  return (
    <div
      className={[
        "flex items-start gap-2.5 rounded-[12px] p-3 text-[15px] leading-[22px] text-text",
        isWarning ? "bg-warning-soft" : "bg-info-soft",
        className,
      ].join(" ")}
    >
      {isWarning ? (
        <AlertTriangle className="mt-px h-5 w-5 shrink-0 text-warning" aria-hidden="true" />
      ) : (
        <Megaphone className="mt-px h-5 w-5 shrink-0 text-info" aria-hidden="true" />
      )}
      <p className="min-w-0 flex-1 wrap-break-word">
        {message}
        {hasLink ? (
          <>
            {" "}
            <span className="font-medium text-info underline underline-offset-2">อ่านเพิ่มเติม</span>
          </>
        ) : null}
      </p>
      {dismissible ? (
        <X className="mt-0.5 h-5 w-5 shrink-0 text-text-muted" aria-hidden="true" />
      ) : null}
    </div>
  );
}
