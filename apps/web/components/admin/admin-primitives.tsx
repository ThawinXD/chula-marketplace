import { AlertTriangle, Info } from "lucide-react";
import type { ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";

export function AdminPageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle: string;
  actions?: ReactNode;
}) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0 max-w-[600px]">
        <h1 className="text-[20px] leading-[30px] font-semibold text-text">{title}</h1>
        <p className="mt-0.5 text-[15px] leading-[22px] text-text-muted">{subtitle}</p>
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

export function AdminSplitLayout({
  listHeader,
  list,
  detail,
}: {
  listHeader?: ReactNode;
  list: ReactNode;
  detail: ReactNode;
}) {
  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(320px,420px)_minmax(0,1fr)]">
      <div className="flex flex-col gap-3">
        {listHeader}
        {list}
      </div>
      {/* The detail stays in view while a long list scrolls the page; a detail taller than the
          screen scrolls inside itself. 28px matches the page's top padding. */}
      <div className="min-w-0 lg:sticky lg:top-7 lg:max-h-[calc(100dvh-3.5rem)] lg:overflow-y-auto lg:overscroll-contain">
        {detail}
      </div>
    </div>
  );
}

/** Bordered card that holds the rows of the left-hand list. */
export function AdminListPanel({ children }: { children: ReactNode }) {
  return (
    <div className="divide-y divide-border overflow-hidden rounded-[16px] border border-border bg-surface">
      {children}
    </div>
  );
}

/** Grey card for list messages such as "กำลังค้นหา…" or "ไม่พบ…". */
export function AdminListMessage({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-[16px] border border-border bg-surface p-6 text-center text-[15px] leading-[22px] text-text-muted">
      {children}
    </div>
  );
}

/** One selectable row of the left-hand list: a 48 px tile, two lines of text and status badges. */
export function AdminListRow({
  selected,
  onClick,
  media,
  title,
  subtitle,
  status,
}: {
  selected: boolean;
  onClick: () => void;
  media: ReactNode;
  title: ReactNode;
  subtitle: ReactNode;
  status?: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={selected ? "true" : undefined}
      className={[
        "flex w-full cursor-pointer items-center gap-3 px-4 py-3.5 text-left transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary",
        selected ? "bg-primary-soft" : "hover:bg-surface-muted/60",
      ].join(" ")}
    >
      {media}
      <div className="min-w-0 flex-1">
        <p className="truncate text-[16px] leading-[24px] font-medium text-text">{title}</p>
        <p className="mt-0.5 line-clamp-2 text-[15px] leading-[22px] text-text-muted">{subtitle}</p>
      </div>
      {status ? <div className="flex shrink-0 flex-col items-end gap-1">{status}</div> : null}
    </button>
  );
}

/** Search box above a list: grey fill, no border. */
export function AdminSearchBox({
  value,
  onChange,
  onSubmit,
  onClear,
  placeholder,
  icon,
  clearIcon,
}: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  onClear: () => void;
  placeholder: string;
  icon: ReactNode;
  clearIcon: ReactNode;
}) {
  return (
    <form onSubmit={onSubmit} className="relative">
      <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-text-muted">
        {icon}
      </span>
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-11 w-full rounded-[12px] bg-surface-muted pr-9 pl-[42px] text-[15px] leading-[24px] text-text placeholder:text-text-subtle focus:ring-2 focus:ring-primary/20 focus:outline-none"
      />
      {value ? (
        <button
          type="button"
          aria-label="ล้างคำค้นหา"
          onClick={onClear}
          className="absolute top-1/2 right-2.5 inline-flex h-6 w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-text-muted hover:bg-border/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          {clearIcon}
        </button>
      ) : null}
    </form>
  );
}

/** Right-hand detail card. */
export function AdminDetailPanel({ children }: { children: ReactNode }) {
  return (
    <section className="flex flex-col gap-[18px] rounded-[16px] border border-border bg-surface p-6">
      {children}
    </section>
  );
}

/** Top of a detail card: a 112 px tile, badges, title, an optional price and a muted line. */
export function AdminDetailHero({
  media,
  badges,
  title,
  titleAside,
  price,
  meta,
}: {
  media?: ReactNode;
  badges?: ReactNode;
  title: ReactNode;
  titleAside?: ReactNode;
  price?: ReactNode;
  meta?: ReactNode;
}) {
  return (
    <div className="flex items-start gap-4">
      {media}
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {badges ? <div className="flex flex-wrap items-center gap-1.5">{badges}</div> : null}
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="wrap-anywhere text-[20px] leading-[30px] font-semibold text-text">
            {title}
          </h2>
          {titleAside}
        </div>
        {price ? (
          <p className="text-[16px] leading-[24px] font-bold text-primary">{price}</p>
        ) : null}
        {meta ? (
          <p className="wrap-anywhere text-[15px] leading-[22px] text-text-muted">{meta}</p>
        ) : null}
      </div>
    </div>
  );
}

export function AdminDivider() {
  return <hr className="border-border" />;
}

export function AdminSectionTitle({ children }: { children: ReactNode }) {
  return <h3 className="text-[17px] leading-[26px] font-semibold text-text">{children}</h3>;
}

/** The row of action buttons and pink text links at the bottom of a detail card. */
export function AdminActionsRow({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-center gap-2.5">{children}</div>;
}

export function AdminInfoNotice({
  tone = "info",
  children,
}: {
  tone?: "info" | "warning" | "danger";
  children: ReactNode;
}) {
  const style =
    tone === "danger"
      ? "bg-danger-soft text-danger"
      : tone === "warning"
        ? "bg-warning-soft text-text"
        : "bg-info-soft text-text";
  const iconColor = tone === "danger" ? "" : tone === "warning" ? "text-warning" : "text-info";
  const Icon = tone === "info" ? Info : AlertTriangle;

  return (
    <div
      role={tone === "danger" ? "alert" : undefined}
      className={`flex items-start gap-2.5 rounded-[12px] p-3 text-[15px] leading-[22px] ${style}`}
    >
      <Icon className={`mt-px h-5 w-5 shrink-0 ${iconColor}`} aria-hidden="true" />
      <div className="min-w-0 flex-1 wrap-anywhere">{children}</div>
    </div>
  );
}

export function AdminDetailRowCard({
  badge,
  primary,
  secondary,
}: {
  badge: ReactNode;
  primary: ReactNode;
  secondary?: ReactNode;
}) {
  return (
    <div className="flex items-start gap-3 rounded-[12px] bg-bg px-3.5 py-3">
      <div className="w-[140px] shrink-0">{badge}</div>
      <div className="min-w-0 flex-1">
        <div className="wrap-anywhere text-[15px] leading-[22px] text-text">{primary}</div>
        {secondary ? (
          <div className="mt-0.5 wrap-anywhere text-[15px] leading-[22px] text-text-muted">
            {secondary}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function AdminDetailEmpty({
  message = "เลือกรายการทางซ้ายเพื่อดูรายละเอียด",
}: {
  message?: string;
}) {
  return (
    <div className="flex min-h-[300px] items-center justify-center rounded-[16px] border border-border bg-surface p-8 text-center text-[15px] text-text-muted">
      {message}
    </div>
  );
}

export function AdminSplitLoading() {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-5 w-80" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-9 w-24 rounded-full" />
          <Skeleton className="h-9 w-24 rounded-full" />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(320px,420px)_minmax(0,1fr)]">
        <Skeleton className="h-[360px] w-full rounded-[16px]" />
        <Skeleton className="h-[520px] w-full rounded-[16px]" />
      </div>
    </div>
  );
}
