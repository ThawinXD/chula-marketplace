"use client";

import { createContext, useContext, type ReactNode } from "react";
import { SiteBanner } from "./site-banner";

/**
 * Where the site banner (maintenance, offline, announcement) goes on mobile.
 *
 * Normally it sits right under the site header. A page that hides the mobile site header shows its
 * own top bar instead (a back button and title, or the search bar), and the banner belongs under
 * that bar, not above it. So the shell then shows the banner on desktop only, and the page's top
 * bar shows it on mobile by rendering `MobileBannerSlot` right after itself.
 */
const DeferMobileBanner = createContext(false);

export function ShellBanner({
  deferMobile,
  children,
}: {
  deferMobile: boolean;
  children: ReactNode;
}) {
  return (
    <DeferMobileBanner.Provider value={deferMobile}>
      {deferMobile ? (
        <div className="hidden md:block">
          <SiteBanner />
        </div>
      ) : (
        <SiteBanner />
      )}
      {children}
    </DeferMobileBanner.Provider>
  );
}

/** The mobile banner, for a page's own top bar to render right after itself. */
export function MobileBannerSlot() {
  const deferred = useContext(DeferMobileBanner);
  if (!deferred) return null;
  return (
    <div className="md:hidden">
      <SiteBanner />
    </div>
  );
}
