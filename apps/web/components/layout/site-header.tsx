"use client";

import { Plus, Search, User } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSyncExternalStore } from "react";
import { BrandMark } from "@/components/ui/brand-icons";
import { buttonClasses } from "@/components/ui/button";
import { useSiteStatus } from "./status-provider";

const emptySubscribe = () => () => {};

function readSignedInHint(): boolean {
  if (typeof document === "undefined") return false;
  return document.cookie.split(";").some((entry) => entry.trim().startsWith("__Host-signed-in=1"));
}

export interface SiteHeaderProps {
  initialQuery?: string;
}

export function SiteHeader({ initialQuery = "" }: SiteHeaderProps) {
  const router = useRouter();
  const { isOffline, isSearchDegraded } = useSiteStatus();
  const signedIn = useSyncExternalStore(emptySubscribe, readSignedInHint, () => false);

  const searchDisabled = isOffline || isSearchDegraded;

  function handleSearchSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (searchDisabled) return;
    const formData = new FormData(e.currentTarget);
    const trimmed = String(formData.get("q") ?? "").trim();
    if (!trimmed) {
      router.push("/");
      return;
    }
    router.push(`/search?q=${encodeURIComponent(trimmed)}`);
  }

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-surface">
      <div className="mx-auto flex h-[52px] w-full max-w-[1244px] items-center justify-between gap-4 px-4 md:h-[73px] md:px-6">
        <Link href="/" className="inline-flex shrink-0 items-center gap-2">
          <BrandMark size={32} />
          <span className="text-[20px] leading-[30px] font-semibold text-text">ตลาดหอ</span>
        </Link>

        {/* Desktop search bar */}
        <form
          key={initialQuery}
          onSubmit={handleSearchSubmit}
          role="search"
          className="hidden flex-1 max-w-[560px] md:block"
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
              name="q"
              type="search"
              defaultValue={initialQuery}
              disabled={searchDisabled}
              placeholder={
                isSearchDegraded
                  ? "ค้นหาไม่ได้ชั่วคราว"
                  : "ค้นหา เช่น พัดลม ตู้เย็น หนังสือแคล"
              }
              aria-label="ค้นหาประกาศ"
              className="h-full w-full bg-transparent text-[15px] leading-[24px] text-text placeholder:text-text-subtle focus:outline-none disabled:cursor-not-allowed"
            />
          </div>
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
            <div className="flex items-center gap-2">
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
              <Link
                href="/me"
                aria-label="บัญชีของฉัน"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-info-soft text-info hover:bg-primary-soft hover:text-primary transition-colors"
              >
                <User className="h-5 w-5" aria-hidden="true" />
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
