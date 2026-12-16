import type { ReactNode } from "react";
import { BottomNav } from "./bottom-nav";
import { ShellBanner } from "./banner-placement";
import { SiteFooter } from "./site-footer";
import { SiteHeader } from "./site-header";

export interface MarketplaceShellProps {
  children: ReactNode;
  initialQuery?: string;
  showBottomNav?: boolean;
  hideMobileHeader?: boolean;
  mobileFlush?: boolean;
}

export function MarketplaceShell({
  children,
  initialQuery = "",
  showBottomNav = true,
  hideMobileHeader = false,
  mobileFlush = false,
}: MarketplaceShellProps) {
  return (
    <div className="flex min-h-dvh flex-col bg-bg">
      <div className={hideMobileHeader ? "hidden md:block" : ""}>
        <SiteHeader initialQuery={initialQuery} />
      </div>
      <ShellBanner deferMobile={hideMobileHeader}>
        <main
          className={[
            "flex-1",
            showBottomNav
              ? "pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-12"
              : mobileFlush
                ? "pb-0 md:pb-14"
                : "pb-12",
          ].join(" ")}
        >
          {children}
        </main>
        <SiteFooter />
        {showBottomNav ? <BottomNav /> : null}
      </ShellBanner>
    </div>
  );
}
