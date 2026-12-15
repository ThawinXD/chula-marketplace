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
    <header className="mb-5 flex flex-wrap items-start justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-[24px] leading-[32px] font-bold text-text">{title}</h1>
        <p className="mt-1 text-[14px] leading-[22px] text-text-muted">{subtitle}</p>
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
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[380px_minmax(0,1fr)] xl:grid-cols-[410px_minmax(0,1fr)]">
      <div className="flex flex-col gap-3">
        {listHeader}
        {list}
      </div>
      <div className="min-w-0">{detail}</div>
    </div>
  );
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
        ? "bg-warning-soft text-warning"
        : "bg-info-soft text-text";
  const Icon = tone === "info" ? Info : AlertTriangle;

  return (
    <div
      role={tone === "danger" ? "alert" : undefined}
      className={`flex items-start gap-2.5 rounded-[12px] px-3.5 py-3 text-[13px] leading-[20px] md:text-[14px] ${style}`}
    >
      <Icon
        className={`mt-0.5 h-4 w-4 shrink-0 ${tone === "info" ? "text-info" : ""}`}
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1 wrap-break-word">{children}</div>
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
    <div className="flex items-start gap-3 rounded-[12px] bg-bg p-3.5">
      <div className="w-[140px] shrink-0 pt-0.5">{badge}</div>
      <div className="min-w-0 flex-1">
        <div className="wrap-break-word text-[14px] leading-[22px] text-text">{primary}</div>
        {secondary ? (
          <div className="mt-0.5 wrap-break-word text-[13px] leading-[20px] text-text-muted">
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
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[380px_minmax(0,1fr)] xl:grid-cols-[410px_minmax(0,1fr)]">
        <Skeleton className="h-[360px] w-full rounded-[16px]" />
        <Skeleton className="h-[520px] w-full rounded-[16px]" />
      </div>
    </div>
  );
}
