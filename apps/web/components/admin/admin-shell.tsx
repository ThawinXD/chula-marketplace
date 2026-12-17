"use client";

import {
  ArrowLeft,
  Eye,
  FileText,
  Flag,
  LayoutGrid,
  Megaphone,
  Monitor,
  User,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { BrandMark } from "@/components/ui/brand-icons";
import { buttonClasses } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

export interface AdminShellProps {
  openReportsCount: number;
  pendingTakedownsCount: number;
  children: ReactNode;
}

interface AdminNavItem {
  href: string;
  label: string;
  icon: typeof Flag;
  badgeCount?: number;
  /** Pink badge: open reports need attention on every page; other counts stay grey. */
  badgeTone?: "attention" | "neutral";
}

function buildAdminNavItems(
  openReportsCount: number,
  pendingTakedownsCount: number,
): readonly AdminNavItem[] {
  return [
    {
      href: "/admin/reports",
      label: "รายงานที่รอตรวจ",
      icon: Flag,
      badgeCount: openReportsCount,
      badgeTone: "attention",
    },
    {
      href: "/admin/items",
      label: "ประกาศทั้งหมด",
      icon: LayoutGrid,
    },
    {
      href: "/admin/users",
      label: "ผู้ใช้",
      icon: User,
    },
    {
      href: "/admin/takedowns",
      label: "คำขอลบเนื้อหา",
      icon: FileText,
      badgeCount: pendingTakedownsCount,
      badgeTone: "neutral",
    },
    {
      href: "/admin/announcements",
      label: "แจ้งข่าวทั้งเว็บ",
      icon: Megaphone,
    },
    {
      href: "/admin/logs",
      label: "บันทึกการใช้งาน",
      icon: Eye,
    },
  ];
}

function AdminSidebarNavList({
  navItems,
  pathname,
}: {
  navItems: readonly AdminNavItem[];
  pathname: string | null;
}) {
  return (
    <nav aria-label="เมนูผู้ดูแลระบบ" className="flex flex-col gap-1">
      {navItems.map((item) => {
        const Icon = item.icon;
        const active =
          pathname !== null &&
          (pathname === item.href || pathname.startsWith(`${item.href}/`));
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={[
              "flex h-11 items-center justify-between gap-2.5 rounded-[10px] px-3 text-[15px] leading-[24px] transition-colors",
              active
                ? "bg-primary-soft font-medium text-primary"
                : "text-text hover:bg-surface-muted",
            ].join(" ")}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span className="truncate">{item.label}</span>
            </span>
            {item.badgeCount && item.badgeCount > 0 ? (
              <span
                className={[
                  "inline-flex h-[22px] min-w-[25px] items-center justify-center rounded-[6px] px-2 text-[15px] leading-[20px] font-medium",
                  item.badgeTone === "attention"
                    ? "bg-primary-soft text-primary"
                    : "bg-surface-muted text-text-muted",
                ].join(" ")}
              >
                {item.badgeCount}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}

function AdminSidebarNav({ navItems }: { navItems: readonly AdminNavItem[] }) {
  const pathname = usePathname();
  return <AdminSidebarNavList navItems={navItems} pathname={pathname} />;
}

export function AdminPageSkeleton() {
  return (
    <div className="flex flex-col gap-5" aria-busy="true" aria-label="กำลังโหลดข้อมูลผู้ดูแล">
      <div className="flex items-center justify-between gap-4">
        <Skeleton className="h-8 w-52" />
        <Skeleton className="h-10 w-32 rounded-[10px]" />
      </div>
      <Skeleton className="h-11 w-full rounded-[12px]" />
      <div className="flex flex-col gap-3">
        <Skeleton className="h-24 w-full rounded-[16px]" />
        <Skeleton className="h-24 w-full rounded-[16px]" />
        <Skeleton className="h-24 w-full rounded-[16px]" />
      </div>
    </div>
  );
}

export function AdminShell({
  openReportsCount,
  pendingTakedownsCount,
  children,
}: AdminShellProps) {
  const navItems = buildAdminNavItems(openReportsCount, pendingTakedownsCount);

  return (
    <div className="min-h-screen bg-bg">
      {/* Narrow viewport warning (Figma 8 · desktop-only notice) */}
      <div className="flex min-h-screen flex-col items-center justify-center px-6 text-center lg:hidden">
        <div className="max-w-[400px] rounded-[20px] border border-border bg-surface p-7 shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-surface-muted text-text-muted">
            <Monitor className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-[20px] leading-[28px] font-semibold text-text">
            ผู้ดูแลใช้งานบนเดสก์ท็อปเท่านั้น
          </h1>
          <p className="mt-2 text-[14px] leading-[22px] text-text-muted">
            หน้าจอจัดการรายงาน คำขอลบเนื้อหา และบันทึกการใช้งานออกแบบมาสำหรับหน้าจอความกว้าง
            ตั้งแต่ 1024 px ขึ้นไป
          </p>
          <div className="mt-5">
            <Link
              href="/"
              className={buttonClasses({ variant: "primary", size: "lg", fullWidth: true })}
            >
              กลับหน้าแรก
            </Link>
          </div>
        </div>
      </div>

      {/* Desktop 1024px+ layout */}
      <div className="hidden min-h-screen lg:flex">
        <aside className="sticky top-0 flex h-screen w-[240px] shrink-0 flex-col justify-between border-r border-border bg-surface px-3 py-5">
          <div className="flex flex-col gap-1">
            <Link href="/admin/reports" className="flex items-center gap-2 px-2 pb-5">
              <BrandMark size={32} />
              <div className="min-w-0">
                <p className="text-[17px] leading-[26px] font-semibold text-text">ตลาดหอ</p>
                <p className="text-[15px] leading-[22px] text-text-muted">ผู้ดูแลระบบ</p>
              </div>
            </Link>

            <Suspense fallback={<AdminSidebarNavList navItems={navItems} pathname={null} />}>
              <AdminSidebarNav navItems={navItems} />
            </Suspense>
          </div>

          {/* Not in the design, which has no way back to the marketplace other than the browser. */}
          <Link
            href="/"
            className="flex h-11 items-center gap-2.5 rounded-[10px] px-3 text-[15px] leading-[24px] text-text-muted transition-colors hover:bg-surface-muted hover:text-text"
          >
            <ArrowLeft className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>กลับหน้าตลาด</span>
          </Link>
        </aside>

        <main className="min-w-0 flex-1 px-8 pt-7 pb-10">
          <div className="mx-auto w-full max-w-[1100px]">{children}</div>
        </main>
      </div>
    </div>
  );
}
