import { forwardRef, type ButtonHTMLAttributes } from "react";
import { resolveDefaultDisplayClass } from "@/lib/ui-classes";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "lg" | "sm";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  loading?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-primary text-on-primary hover:bg-[#a61e4d] active:bg-[#8e1941] disabled:bg-primary/40",
  secondary:
    "bg-surface text-text border border-border hover:bg-surface-muted active:bg-border/50 disabled:opacity-50",
  ghost:
    "bg-transparent text-primary hover:bg-primary-soft/60 active:bg-primary-soft disabled:opacity-45",
  danger:
    "bg-danger text-on-primary hover:bg-[#a82626] active:bg-[#902020] disabled:bg-danger/45",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  lg: "h-12 px-5 rounded-[12px] text-[15px] leading-[22px] font-semibold gap-2",
  sm: "h-9 px-3.5 rounded-[10px] text-[13px] leading-[18px] font-medium gap-1.5 md:text-[15px] md:leading-[22px]",
};

export function buttonClasses({
  variant = "primary",
  size = "lg",
  fullWidth = false,
  className = "",
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  className?: string;
}): string {
  return [
    resolveDefaultDisplayClass("inline-flex", className),
    "items-center justify-center whitespace-nowrap transition-colors cursor-pointer",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
    "disabled:cursor-not-allowed",
    VARIANT_CLASSES[variant],
    SIZE_CLASSES[size],
    fullWidth ? "w-full" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = "primary",
    size = "lg",
    fullWidth = false,
    loading = false,
    disabled,
    className = "",
    type = "button",
    children,
    ...props
  },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClasses({ variant, size, fullWidth, className })}
      {...props}
    >
      {children}
    </button>
  );
});
