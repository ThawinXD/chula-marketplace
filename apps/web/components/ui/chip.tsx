import type { ButtonHTMLAttributes } from "react";
import { resolveDefaultDisplayClass } from "@/lib/ui-classes";

export interface ChipProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  selected?: boolean;
}

export function chipClasses(selected: boolean, className = ""): string {
  return [
    resolveDefaultDisplayClass("inline-flex", className),
    "h-[34px] shrink-0 items-center justify-center gap-1.5 rounded-full px-3.5 text-[13px] leading-[18px] font-medium transition-colors whitespace-nowrap cursor-pointer md:h-[36px] md:text-[15px] md:leading-[22px]",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
    "disabled:opacity-50 disabled:cursor-not-allowed",
    selected
      ? "bg-primary-soft text-primary border border-primary"
      : "bg-surface text-text border border-border hover:bg-surface-muted",
    className,
  ]
    .filter(Boolean)
    .join(" ");
}

export function Chip({
  selected = false,
  className = "",
  type = "button",
  children,
  ...props
}: ChipProps) {
  return (
    <button
      type={type}
      aria-pressed={selected}
      className={chipClasses(selected, className)}
      {...props}
    >
      {children}
    </button>
  );
}
