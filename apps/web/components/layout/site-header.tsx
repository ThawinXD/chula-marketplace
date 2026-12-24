"use client";

import { Plus, Search, User, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import { BrandMark } from "@/components/ui/brand-icons";
import { buttonClasses } from "@/components/ui/button";
import { buildFilterHref, parseFiltersFromLocation } from "@/lib/browse-query";
import { revalidateAfterNavigation, useHeaderProfile } from "@/lib/header-profile";
import { NotificationBell } from "./notification-bell";
import { SearchSuggestionsList, useSearchSuggestions } from "./search-suggestions";
import { useSiteStatus } from "./status-provider";

export interface SiteHeaderProps {
  initialQuery?: string;
}

function SiteHeaderRouteSync({
  onSyncQuery,
}: {
  onSyncQuery: (nextQuery: string) => void;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const urlQuery = searchParams.get("q") ?? "";
  const routeKey = `${pathname}?${searchParams.toString()}`;
  const lastSyncedRouteRef = useRef<string | null>(null);
  const deactivatedRef = useRef(false);

  useEffect(() => {
    // Sync only on route transitions or <Activity> re-activation so late Suspense
    // hydration on initial mount cannot overwrite query text typed right after load.
    if (
      deactivatedRef.current ||
      (lastSyncedRouteRef.current !== null && lastSyncedRouteRef.current !== routeKey)
    ) {
      onSyncQuery(urlQuery);
    }
    lastSyncedRouteRef.current = routeKey;
    deactivatedRef.current = false;
    return () => {
      deactivatedRef.current = true;
    };
  }, [routeKey, urlQuery, onSyncQuery]);

  useEffect(() => {
    revalidateAfterNavigation();
  }, [pathname]);

  return null;
}

export function SiteHeader({ initialQuery = "" }: SiteHeaderProps) {
  const router = useRouter();
  const { isOffline, isSearchDegraded } = useSiteStatus();
  const { signedIn, headerProfile } = useHeaderProfile();
  const [query, setQuery] = useState(initialQuery);
  const [prevInitialQuery, setPrevInitialQuery] = useState(initialQuery);

  if (prevInitialQuery !== initialQuery) {
    setPrevInitialQuery(initialQuery);
    setQuery(initialQuery);
  }

  const handleRouteSyncQuery = useCallback((nextQuery: string) => {
    setQuery(nextQuery);
  }, []);

  const searchDisabled = isOffline || isSearchDegraded;

  function navigateWithQuery(nextQuery: string | undefined) {
    const currentFilters =
      typeof window !== "undefined"
        ? parseFiltersFromLocation(window.location.pathname, window.location.search)
        : {};
    router.push(
      buildFilterHref({
        ...currentFilters,
        q: nextQuery,
        page: 1,
      }),
    );
  }

  const suggestions = useSearchSuggestions({
    query,
    onQueryChange: setQuery,
    onPickQuery: (text) => navigateWithQuery(text),
    disabled: searchDisabled,
  });

  function handleSearchSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (searchDisabled) return;
    const trimmed = query.trim();
    setQuery(trimmed);
    suggestions.close();
    navigateWithQuery(trimmed || undefined);
  }

  function handleClearQuery() {
    setQuery("");
    suggestions.close();
    if (searchDisabled) return;
    const currentFilters =
      typeof window !== "undefined"
        ? parseFiltersFromLocation(window.location.pathname, window.location.search)
        : {};
    if (currentFilters.q) {
      navigateWithQuery(undefined);
    }
  }

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-surface pt-[env(safe-area-inset-top)]">
      <Suspense fallback={null}>
        <SiteHeaderRouteSync onSyncQuery={handleRouteSyncQuery} />
      </Suspense>
      <div className="mx-auto flex h-[52px] w-full max-w-[1292px] items-center justify-between gap-4 px-4 md:h-[73px] md:px-6">
        <Link
          href="/"
          className="inline-flex shrink-0 items-center gap-2 rounded-[8px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <BrandMark size={32} />
          <span className="whitespace-nowrap text-[20px] leading-[30px] font-semibold text-text">ตลาดหอ</span>
        </Link>

        {/* Desktop search bar */}
        <form
          onSubmit={handleSearchSubmit}
          role="search"
          className="relative hidden min-w-0 flex-1 max-w-[560px] md:block"
        >
          <div
            className={[
              "flex h-11 items-center gap-2 rounded-[12px] bg-surface-muted px-3.5 transition-colors",
              searchDisabled
                ? "opacity-60"
                : "focus-within:bg-surface focus-within:ring-2 focus-within:ring-primary/20 focus-within:border focus-within:border-primary",
            ].join(" ")}
          >
            <Search className="h-5 w-5 shrink-0 text-text-subtle" aria-hidden="true" />
            <input
              {...suggestions.inputProps}
              name="q"
              type="search"
              value={searchDisabled ? "" : query}
              disabled={searchDisabled}
              placeholder={
                searchDisabled
                  ? "ค้นหาไม่ได้ชั่วคราว"
                  : "ค้นหา เช่น พัดลม ตู้เย็น หนังสือแคล"
              }
              aria-label="ค้นหาประกาศ"
              className="h-full min-w-0 w-full bg-transparent text-[15px] leading-[24px] text-text placeholder:text-text-subtle focus:outline-none disabled:cursor-not-allowed"
            />
            {query && !searchDisabled ? (
              <button
                type="button"
                onClick={handleClearQuery}
                aria-label="ล้างคำค้นหา"
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-text-subtle hover:bg-black/5 hover:text-text cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : null}
          </div>
          <SearchSuggestionsList combo={suggestions} />
        </form>

        {/* Actions */}
        <div className="flex shrink-0 items-center gap-2.5">
          {isOffline ? (
            <span
              aria-disabled="true"
              className={buttonClasses({
                variant: "primary",
                size: "sm",
                className: "hidden md:inline-flex opacity-45 pointer-events-none",
              })}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>ลงขาย</span>
            </span>
          ) : (
            <Link
              href="/sell"
              className={buttonClasses({
                variant: "primary",
                size: "sm",
                className: "hidden md:inline-flex",
              })}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>ลงขาย</span>
            </Link>
          )}

          {signedIn ? (
            <div className="flex items-center gap-3">
              <Link
                href="/me/listings"
                className={buttonClasses({
                  variant: "secondary",
                  size: "sm",
                  className: "hidden md:inline-flex",
                })}
              >
                ประกาศของฉัน
              </Link>
              <NotificationBell />
              <Link
                href="/me"
                aria-label={
                  headerProfile?.displayName
                    ? `บัญชีของฉัน (${headerProfile.displayName})`
                    : "บัญชีของฉัน"
                }
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-info-soft text-info ring-1 ring-border/60 transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                {headerProfile ? (
                  <Avatar
                    src={headerProfile.avatarUrl}
                    name={headerProfile.displayName}
                    size={36}
                  />
                ) : (
                  <User className="h-5 w-5" aria-hidden="true" />
                )}
              </Link>
            </div>
          ) : isOffline ? (
            <span
              aria-disabled="true"
              className={buttonClasses({
                variant: "secondary",
                size: "sm",
                className: "opacity-45 pointer-events-none",
              })}
            >
              เข้าสู่ระบบ
            </span>
          ) : (
            <Link
              href="/login"
              className={buttonClasses({ variant: "secondary", size: "sm" })}
            >
              เข้าสู่ระบบ
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
