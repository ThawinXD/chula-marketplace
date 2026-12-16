import { PackageX } from "lucide-react";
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
    <section className="mt-8 flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h2 className="text-[17px] leading-[26px] font-semibold text-text">ประกาศล่าสุด</h2>
        <Link href="/" className="text-[13px] leading-[18px] font-medium text-primary hover:underline md:text-[15px] md:leading-[22px]">
          ดูทั้งหมด
        </Link>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-6">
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
      <div className="mx-auto w-full max-w-[1292px] px-4 pt-8 md:px-6 md:pt-12">
        <div className="mx-auto flex max-w-[480px] flex-col items-center rounded-[20px] border border-border bg-surface px-6 py-10 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-surface-muted text-text-muted">
            <PackageX className="h-7 w-7" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-[20px] leading-[30px] font-semibold text-text">
            ไม่พบประกาศนี้
          </h1>
          <p className="mt-2 text-[14px] leading-[22px] text-text-muted md:text-[15px] md:leading-[24px]">
            ประกาศนี้อาจขายไปแล้ว หมดอายุ ถูกลบ หรือลิงก์ไม่ถูกต้อง
          </p>
          <div className="mt-6">
            <Link href="/" className={buttonClasses({ variant: "primary", size: "lg" })}>
              กลับหน้าแรก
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
