import { Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { MarketplaceShell } from "@/components/layout/marketplace-shell";
import { ItemCard } from "@/components/listings/item-card";
import { buttonClasses } from "@/components/ui/button";
import { getSafeLatestBrowse, getSafeMeta } from "@/lib/cached-data";

export const metadata: Metadata = {
  title: "ไม่พบประกาศนี้",
  robots: { index: false, follow: false },
};

async function LatestFallbackRow() {
  const [meta, { data, renderedAt }] = await Promise.all([getSafeMeta(), getSafeLatestBrowse()]);
  if (data.items.length === 0) return null;
  const dormById = new Map(meta.dormBuildings.map((d) => [d.id, d]));

  return (
    <section className="flex flex-col gap-3 md:gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-[17px] leading-[26px] font-semibold text-text">ประกาศล่าสุด</h2>
        <Link
          href="/"
          className="text-[12px] leading-[18px] text-primary hover:underline md:hidden"
        >
          ดูทั้งหมด
        </Link>
      </div>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4 md:gap-6">
        {data.items.slice(0, 4).map((item, idx) => (
          <ItemCard
            key={item.id}
            item={item}
            dorm={item.dormBuildingId ? dormById.get(item.dormBuildingId) : null}
            nowIso={renderedAt}
            priority={idx < 4}
          />
        ))}
      </div>
    </section>
  );
}

export default function ItemNotFound() {
  return (
    <MarketplaceShell>
      {/* Mobile search field under the site header (the desktop header has its own) */}
      <form
        action="/search"
        method="get"
        role="search"
        className="border-b border-border bg-surface px-4 pt-1 pb-3 md:hidden"
      >
        <div className="flex h-11 items-center gap-2 rounded-[12px] bg-surface-muted px-3.5">
          <Search className="h-5 w-5 shrink-0 text-text-subtle" aria-hidden="true" />
          <input
            name="q"
            type="search"
            required
            placeholder="ค้นหา เช่น พัดลม ตู้เย็น หนังสือ"
            aria-label="ค้นหาประกาศ"
            className="h-full w-full bg-transparent text-[15px] leading-[24px] text-text placeholder:text-text-subtle focus:outline-none"
          />
        </div>
      </form>

      <div className="mx-auto flex w-full max-w-[1104px] flex-col gap-3 px-4 pt-4 md:gap-12 md:px-0 md:pt-[52px]">
        <div className="mx-auto flex w-full flex-col items-center gap-2.5 py-3 text-center md:max-w-[520px] md:gap-0 md:rounded-[16px] md:border md:border-border md:bg-surface md:px-8 md:py-8">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-surface-muted text-text-muted">
            <Search className="h-7 w-7" aria-hidden="true" />
          </div>
          <h1 className="text-[20px] leading-[30px] font-semibold text-text md:mt-3.5">
            ไม่พบประกาศนี้
          </h1>
          <p className="text-[15px] leading-[24px] text-text-muted md:mt-3.5">
            ประกาศอาจขายไปแล้ว หมดอายุ หรือผู้ขายปิดประกาศ
            <span className="block md:hidden">ลองดูประกาศอื่นด้านล่าง</span>
          </p>
          <Link
            href="/"
            className={buttonClasses({ variant: "secondary", size: "sm", className: "md:hidden" })}
          >
            ดูประกาศทั้งหมด
          </Link>
          <div className="mt-6 hidden w-full grid-cols-2 gap-3 md:grid">
            <Link href="/browse" className={buttonClasses({ variant: "ghost", size: "lg" })}>
              ค้นหาประกาศ
            </Link>
            <Link href="/" className={buttonClasses({ variant: "primary", size: "lg" })}>
              ดูประกาศทั้งหมด
            </Link>
          </div>
        </div>

        <Suspense fallback={null}>
          <LatestFallbackRow />
        </Suspense>
      </div>
    </MarketplaceShell>
  );
}
