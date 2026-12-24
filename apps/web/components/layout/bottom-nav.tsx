"use client";

import { CirclePlus, Home, LayoutGrid, User } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { useHeaderProfile } from "@/lib/header-profile";
import { useSiteStatus } from "./status-provider";

type NavKey = "home" | "sell" | "listings" | "account";

function activeKeyOf(pathname: string): NavKey {
  if (pathname.startsWith("/sell")) return "sell";
  if (pathname.startsWith("/me/listings")) return "listings";
  if (pathname.startsWith("/me")) return "account";
  return "home";
}

const NAV_ITEMS: Array<{
  key: NavKey;
  label: string;
  href: string;
  icon: typeof Home;
  disableOffline?: boolean;
}> = [
  { key: "home", label: "หน้าแรก", href: "/", icon: Home },
  { key: "sell", label: "ลงขาย", href: "/sell", icon: CirclePlus, disableOffline: true },
  { key: "listings", label: "ประกาศของฉัน", href: "/me/listings", icon: LayoutGrid },
  { key: "account", label: "บัญชี", href: "/me", icon: User },
];

function BottomNavItems({ active }: { active: NavKey | null }) {
  const { isOffline } = useSiteStatus();
  const { signedIn, unreadNotifications } = useHeaderProfile();

  return (
    <div className="mx-auto grid h-16 max-w-[480px] grid-cols-4 items-center px-1">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const isActive = active === item.key;
        const disabled = Boolean(isOffline && item.disableOffline);
        const colorClass = isActive ? "text-primary" : "text-text-muted";

        if (disabled) {
          return (
            <span
              key={item.key}
              aria-disabled="true"
              className="flex flex-col items-center justify-center gap-0.5 py-1 text-text-subtle opacity-50"
            >
              <Icon className="h-6 w-6 shrink-0" aria-hidden="true" />
              <span className="max-w-full truncate px-0.5 text-[11px] leading-[16px] font-medium">{item.label}</span>
            </span>
          );
        }

        const showUnreadDot = item.key === "account" && signedIn && unreadNotifications > 0;

        return (
          <Link
            key={item.key}
            href={item.href}
            aria-current={isActive ? "page" : undefined}
            className={[
              "flex flex-col items-center justify-center gap-0.5 py-1 transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary",
              colorClass,
            ].join(" ")}
          >
            {showUnreadDot ? (
              <span className="relative inline-flex">
                <Icon className="h-6 w-6 shrink-0" aria-hidden="true" />
                <span
                  aria-hidden="true"
                  className="absolute -top-0.5 -right-1 h-2.5 w-2.5 rounded-full bg-primary ring-2 ring-surface"
                />
              </span>
            ) : (
              <Icon className="h-6 w-6 shrink-0" aria-hidden="true" />
            )}
            <span className="max-w-full truncate px-0.5 text-[11px] leading-[16px] font-medium">
              {item.label}
              {showUnreadDot ? (
                <span className="sr-only">{` ยังไม่ได้อ่าน ${unreadNotifications} รายการ`}</span>
              ) : null}
            </span>
          </Link>
        );
      })}
    </div>
  );
}

function ActiveBottomNavItems() {
  const pathname = usePathname();
  return <BottomNavItems active={activeKeyOf(pathname)} />;
}

export function BottomNav() {
  return (
    <nav
      aria-label="เมนูหลัก"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <Suspense fallback={<BottomNavItems active={null} />}>
        <ActiveBottomNavItems />
      </Suspense>
    </nav>
  );
}
