import { BadgeCheck, ChevronRight, FileText, LayoutGrid, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LogoutButton } from "@/components/auth/logout-button";
import { MarketplaceShell } from "@/components/layout/marketplace-shell";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { requireAuth } from "@/lib/auth";

export const metadata: Metadata = {
  title: "บัญชีของฉัน",
  robots: { index: false, follow: false },
};

async function AccountHubContent() {
  const { me } = await requireAuth({ nextPath: "/me" });
  const displayName = me.profile.customName ?? me.profile.publicName ?? "สมาชิกตลาดหอ";

  return (
    <div className="mx-auto flex w-full max-w-[680px] flex-col gap-5 px-4 pt-5 md:px-6 md:pt-8">
      <h1 className="text-[20px] leading-[30px] font-semibold text-text">บัญชี</h1>

      {/* Profile summary card */}
      <section className="flex items-center gap-4 rounded-[16px] border border-border bg-surface p-5">
        <Avatar src={me.profile.avatarUrl} name={displayName} size={56} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[17px] leading-[26px] font-semibold text-text">
            {displayName}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            {me.profile.isChulaVerified ? (
              <Badge tone="pink">
                <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>นิสิตจุฬาฯ ยืนยันแล้ว</span>
              </Badge>
            ) : (
              <Badge tone="gray">สมาชิกทั่วไป</Badge>
            )}
            <Badge tone={me.quota.live >= me.quota.max ? "amber" : "green"}>
              ประกาศที่แสดงอยู่ {me.quota.live} / {me.quota.max}
            </Badge>
          </div>
        </div>
      </section>

      {/* Primary account links */}
      <nav
        aria-label="เมนูบัญชี"
        className="divide-y divide-border overflow-hidden rounded-[16px] border border-border bg-surface"
      >
        <Link
          href="/me/listings"
          className="flex min-h-[56px] items-center justify-between gap-3 px-4 py-3 hover:bg-surface-muted transition-colors"
        >
          <span className="flex items-center gap-3 text-[15px] font-medium text-text">
            <LayoutGrid className="h-5 w-5 text-text-muted" aria-hidden="true" />
            <span>ประกาศของฉัน</span>
          </span>
          <ChevronRight className="h-5 w-5 text-text-subtle" aria-hidden="true" />
        </Link>

        <Link
          href="/legal/terms"
          className="flex min-h-[56px] items-center justify-between gap-3 px-4 py-3 hover:bg-surface-muted transition-colors"
        >
          <span className="flex items-center gap-3 text-[15px] font-medium text-text">
            <FileText className="h-5 w-5 text-text-muted" aria-hidden="true" />
            <span>ข้อกำหนดการใช้งาน</span>
          </span>
          <ChevronRight className="h-5 w-5 text-text-subtle" aria-hidden="true" />
        </Link>

        <Link
          href="/legal/privacy"
          className="flex min-h-[56px] items-center justify-between gap-3 px-4 py-3 hover:bg-surface-muted transition-colors"
        >
          <span className="flex items-center gap-3 text-[15px] font-medium text-text">
            <ShieldCheck className="h-5 w-5 text-text-muted" aria-hidden="true" />
            <span>ประกาศความเป็นส่วนตัว</span>
          </span>
          <ChevronRight className="h-5 w-5 text-text-subtle" aria-hidden="true" />
        </Link>
      </nav>

      <div className="pt-1">
        <LogoutButton variant="secondary" size="lg" fullWidth />
      </div>
    </div>
  );
}

export default function AccountPage() {
  return (
    <MarketplaceShell>
      <Suspense
        fallback={
          <div className="mx-auto flex w-full max-w-[680px] flex-col gap-4 px-4 pt-6">
            <Skeleton className="h-8 w-24" />
            <Skeleton className="h-24 w-full rounded-[16px]" />
            <Skeleton className="h-44 w-full rounded-[16px]" />
          </div>
        }
      >
        <AccountHubContent />
      </Suspense>
    </MarketplaceShell>
  );
}
