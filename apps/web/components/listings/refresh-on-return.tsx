"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { useSiteStatus } from "@/components/layout/status-provider";

/** How long the tab must have been away before coming back refreshes the listings. */
export const REFRESH_AFTER_AWAY_MS = 5 * 60_000;

/**
 * The browse pages are cached with stale-while-revalidate: after a quiet spell the first request
 * gets the old copy while the server rebuilds it in the background. A second refresh this much
 * later picks up the rebuilt page. (If the home server is down, the rebuild fails and the cached
 * page simply stays, which is what keeps browsing up during outages.)
 */
export const FOLLOW_UP_REFRESH_MS = 3_000;

/**
 * A cached copy older than this is past the browse cache's 60-second revalidate time (plus room
 * for clock differences), so loading it made the server start a rebuild.
 */
export const STALE_COPY_MS = 90_000;

/**
 * Render times this page already refreshed for. If the rebuild failed (home server down), the
 * refresh brings back the same copy; remembering it stops a refresh loop.
 */
const refreshedFor = new Set<string>();

/**
 * Keeps a browse page's listings current. Renders nothing; `router.refresh()` keeps scroll position
 * and client state (open sheets, typed queries), so the list just updates in place.
 *
 * - Coming back to the tab, or the browser restoring it from its back/forward cache, after at
 *   least REFRESH_AFTER_AWAY_MS away: refresh, then once more FOLLOW_UP_REFRESH_MS later.
 * - Loading a cached copy (`renderedAt`, when it was built) older than STALE_COPY_MS, which is what
 *   opening the browser or a restored tab after a quiet spell gets: refresh once,
 *   FOLLOW_UP_REFRESH_MS later, to pick up the rebuilt page. Never twice for the same copy.
 */
export function RefreshOnReturn({
  afterMs = REFRESH_AFTER_AWAY_MS,
  renderedAt = null,
  twoStepSwr = true,
}: {
  afterMs?: number;
  /** When this page's data was fetched; null or missing skips the stale-copy check. */
  renderedAt?: string | null;
  /**
   * Cached browse routes (`/`, `/c/[slug]`) revalidate with a 2-step SWR refresh;
   * dynamic SSR routes (`/browse`, `/search`) only need a single refresh.
   */
  twoStepSwr?: boolean;
}) {
  const router = useRouter();
  const { isOffline } = useSiteStatus();
  const isOfflineRef = useRef(isOffline);

  useEffect(() => {
    isOfflineRef.current = isOffline;
  }, [isOffline]);

  useEffect(() => {
    if (!renderedAt || refreshedFor.has(renderedAt)) return;
    const age = Date.now() - Date.parse(renderedAt);
    if (!(age > STALE_COPY_MS)) return;
    const timer = setTimeout(() => {
      if (isOfflineRef.current) return;
      refreshedFor.add(renderedAt);
      router.refresh();
    }, FOLLOW_UP_REFRESH_MS);
    return () => clearTimeout(timer);
  }, [renderedAt, router]);

  useEffect(() => {
    let awaySince: number | null = document.visibilityState === "hidden" ? Date.now() : null;
    let followUp: ReturnType<typeof setTimeout> | undefined;

    const leave = () => {
      awaySince ??= Date.now();
    };
    const comeBack = () => {
      if (awaySince === null) return;
      const away = Date.now() - awaySince;
      awaySince = null;
      if (away < afterMs || isOfflineRef.current) return;
      router.refresh();
      clearTimeout(followUp);
      if (twoStepSwr) {
        followUp = setTimeout(() => {
          if (!isOfflineRef.current) router.refresh();
        }, FOLLOW_UP_REFRESH_MS);
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") leave();
      else comeBack();
    };
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) comeBack();
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", leave);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("pageshow", onPageShow);
      clearTimeout(followUp);
    };
  }, [router, afterMs, twoStepSwr]);

  return null;
}
