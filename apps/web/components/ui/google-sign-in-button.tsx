import { GoogleLogo } from "./brand-icons";

export interface GoogleSignInButtonProps {
  href: string;
  label?: string;
  disabled?: boolean;
  className?: string;
}

export function GoogleSignInButton({
  href,
  label = "ลงชื่อเข้าใช้ด้วย Google",
  disabled = false,
  className = "",
}: GoogleSignInButtonProps) {
  if (disabled) {
    return (
      <span
        aria-disabled="true"
        className={[
          "inline-flex h-12 w-full items-center justify-center gap-3 rounded-[12px] border border-border bg-surface-muted px-5 text-[15px] leading-[22px] font-semibold text-text-muted cursor-not-allowed",
          className,
        ]
          .filter(Boolean)
          .join(" ")}
      >
        <GoogleLogo />
        <span>{label}</span>
      </span>
    );
  }

  return (
    <a
      href={href}
      className={[
        "inline-flex h-12 w-full items-center justify-center gap-3 rounded-[12px] border border-border bg-surface px-5 text-[15px] leading-[22px] font-semibold text-text transition-colors hover:bg-surface-muted active:bg-border/40",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <GoogleLogo />
      <span>{label}</span>
    </a>
  );
}
