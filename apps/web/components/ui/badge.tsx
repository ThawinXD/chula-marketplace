import type { HTMLAttributes } from "react";

export type BadgeTone = "pink" | "green" | "amber" | "red" | "blue" | "gray";

const TONE_CLASSES: Record<BadgeTone, string> = {
  pink: "bg-primary-soft text-primary",
  green: "bg-success-soft text-success",
  amber: "bg-warning-soft text-warning",
  red: "bg-danger-soft text-danger",
  blue: "bg-info-soft text-info",
  gray: "bg-surface-muted text-text-muted",
};

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
}

export function Badge({ tone = "gray", className = "", children, ...props }: BadgeProps) {
  return (
    <span
      className={[
        "inline-flex items-center gap-1 rounded-[6px] px-2 py-[3px] text-[12px] leading-[16px] font-medium whitespace-nowrap md:px-2.5 md:py-0.5 md:text-[15px] md:leading-[20px]",
        TONE_CLASSES[tone],
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...props}
    >
      {children}
    </span>
  );
}
