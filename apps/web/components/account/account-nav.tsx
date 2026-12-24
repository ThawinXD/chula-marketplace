"use client";

import {
  Bell,
  ChevronRight,
  LayoutGrid,
  LogOut,
  Monitor,
  ShieldCheck,
  User,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useState, type ReactNode } from "react";
import { AppBar } from "@/components/layout/app-bar";
import { MobileBannerSlot } from "@/components/layout/banner-placement";
import { MarketplaceShell } from "@/components/layout/marketplace-shell";
import { formatUnreadBadge } from "@/components/layout/notification-bell";
import { performLogout, useHeaderProfile } from "@/lib/header-profile";

interface AccountNavItem {
  key: "profile" | "listings" | "notifications" | "sessions" | "privacy";
  href: string;
  label: string;
  icon: typeof User;
}

const ACCOUNT_NAV_ITEMS: readonly AccountNavItem[] = [
  { key: "profile", href: "/me/profile", label: "โปรไฟล์", icon: User },
  { key: "listings", href: "/me/listings", label: "ประกาศของฉัน", icon: LayoutGrid },
  { key: "notifications", href: "/me/notifications", label: "การแจ้งเตือน", icon: Bell },
  { key: "sessions", href: "/me/sessions", label: "อุปกรณ์ที่เข้าสู่ระบบ", icon: Monitor },
  {
    key: "privacy",
    href: "/me/privacy",
    label: "ข้อมูลและความเป็นส่วนตัว",
    icon: ShieldCheck,
  },
];

function pageTitleForPath(pathname: string): string | null {
  if (pathname.startsWith("/me/profile")) return "แก้ไขโปรไฟล์";
  if (pathname.startsWith("/me/listings")) return "ประกาศของฉัน";
  if (pathname.startsWith("/me/notifications")) return "การแจ้งเตือน";
  if (pathname.startsWith("/me/sessions")) return "อุปกรณ์ที่เข้าสู่ระบบ";
  if (pathname.startsWith("/me/privacy")) return "ข้อมูลและความเป็นส่วนตัว";
  return null;
}

function AccountNavInner() {
  const pathname = usePathname();
  const router = useRouter();
  const { unreadNotifications } = useHeaderProfile();
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await performLogout();
    } finally {
      router.push("/");
      router.refresh();
    }
  }

  return (
    <nav aria-label="เมนูบัญชี" className="hidden w-[220px] shrink-0 flex-col gap-0.5 lg:w-[260px] md:flex">
      {ACCOUNT_NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.key}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={[
              "flex h-[42px] items-center gap-2.5 rounded-[10px] px-3 text-[15px] leading-[22px] transition-colors",
              active
                ? "bg-primary-soft font-medium text-primary"
                : "text-text hover:bg-surface-muted",
            ].join(" ")}
          >
            <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span className="truncate">{item.label}</span>
            {item.key === "notifications" && unreadNotifications > 0 ? (
              <>
                <span
                  aria-hidden="true"
                  className="ml-auto inline-flex h-5 min-w-[20px] shrink-0 items-center justify-center rounded-full bg-primary px-1.5 text-[15px] leading-[20px] font-medium text-on-primary"
                >
                  {formatUnreadBadge(unreadNotifications)}
                </span>
                <span className="sr-only">{` ยังไม่ได้อ่าน ${unreadNotifications} รายการ`}</span>
              </>
            ) : null}
          </Link>
        );
      })}

      <button
        type="button"
        disabled={loggingOut}
        onClick={() => void handleLogout()}
        className="flex h-[42px] items-center gap-2.5 rounded-[10px] px-3 text-left text-[15px] leading-[22px] text-text hover:bg-surface-muted transition-colors disabled:opacity-60 cursor-pointer"
      >
        <LogOut className="h-5 w-5 shrink-0" aria-hidden="true" />
        <span>{loggingOut ? "กำลังออกจากระบบ…" : "ออกจากระบบ"}</span>
      </button>
    </nav>
  );
}

function AccountBreadcrumbInner({ className = "" }: { className?: string }) {
  const pathname = usePathname();
  const leafLabel = pageTitleForPath(pathname);

  return (
    <nav
      aria-label="ตำแหน่งหน้า"
      className={[
        "hidden items-center gap-1.5 text-[15px] leading-[22px] text-text-muted md:flex",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {leafLabel ? (
        <>
          <Link href="/me" className="hover:text-primary transition-colors">
            บัญชี
          </Link>
          <ChevronRight className="h-3.5 w-3.5 text-text-subtle" aria-hidden="true" />
          <span className="text-text">{leafLabel}</span>
        </>
      ) : (
        <span className="text-text">บัญชี</span>
      )}
    </nav>
  );
}

export interface AccountShellProps {
  children: ReactNode;
  appBarTitle?: string;
  appBarBackHref?: string;
  appBarBorderless?: boolean;
  mobileTopTitle?: string;
  hideMobileHeader?: boolean;
  showBottomNav?: boolean;
  /** No bottom padding on mobile, for pages that end in a sticky action bar. */
  mobileFlush?: boolean;
}

export function AccountShell({
  children,
  appBarTitle,
  appBarBackHref = "/me",
  appBarBorderless = false,
  mobileTopTitle,
  hideMobileHeader = true,
  showBottomNav = false,
  mobileFlush = false,
}: AccountShellProps) {
  return (
    <MarketplaceShell
      hideMobileHeader={hideMobileHeader}
      showBottomNav={showBottomNav}
      mobileFlush={mobileFlush}
    >
      {appBarTitle ? (
        <AppBar title={appBarTitle} backHref={appBarBackHref} borderless={appBarBorderless} />
      ) : null}
      {!appBarTitle && mobileTopTitle ? (
        <div className="sticky top-0 z-30 bg-surface pt-[env(safe-area-inset-top)] md:hidden">
          <div className="flex h-[54px] items-center px-4">
            <h1 className="text-[20px] leading-[30px] font-semibold text-text">
              {mobileTopTitle}
            </h1>
          </div>
        </div>
      ) : null}
      {!appBarTitle && mobileTopTitle ? <MobileBannerSlot /> : null}

      <div className="mx-auto w-full max-w-[1152px] px-4 pt-4 md:px-6 md:pt-7">
        <Suspense fallback={<div className="mb-5 hidden h-5 md:block" />}>
          <AccountBreadcrumbInner className="mb-5 md:mb-6" />
        </Suspense>

        <div className="flex flex-col gap-6 md:flex-row md:items-start md:gap-8 lg:gap-12">
          <Suspense
            fallback={<div className="hidden h-64 w-[220px] shrink-0 lg:w-[260px] md:block" />}
          >
            <AccountNavInner />
          </Suspense>

          <div className="min-w-0 flex-1">{children}</div>
        </div>
      </div>
    </MarketplaceShell>
  );
}
