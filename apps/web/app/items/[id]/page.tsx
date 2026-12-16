import { BadgeCheck, ChevronRight, Clock, MapPin } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import { AppBar } from "@/components/layout/app-bar";
import { MarketplaceShell } from "@/components/layout/marketplace-shell";
import { ContactCard } from "@/components/listings/contact-card";
import { DetailMobileMenu } from "@/components/listings/detail-mobile-menu";
import { ItemCard } from "@/components/listings/item-card";
import {
  ItemViewerProvider,
  ReportDesktopButton,
  ReportMobileFooter,
} from "@/components/listings/item-viewer-context";
import { PhotoGallery } from "@/components/listings/photo-gallery";
import { ShareButton } from "@/components/listings/share-button";
import { ViewBeacon } from "@/components/listings/view-beacon";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  getCachedMoreFromDorm,
  getCachedPublicItem,
  getCachedPublicItemView,
  getSafeMeta,
} from "@/lib/cached-data";
import { getServerEnv } from "@/lib/env";
import {
  formatPriceThb,
  formatRelativeThaiTime,
  formatThaiShortDate,
  formatTimeRemainingThai,
} from "@/lib/format";
import { computeOgCardVersion } from "@/lib/og-version";

export async function generateMetadata(props: PageProps<"/items/[id]">): Promise<Metadata> {
  const { id } = await props.params;
  const item = await getCachedPublicItem(id).catch((err) => {
    unstable_rethrow(err);
    return null;
  });
  if (!item) {
    return {
      title: "ไม่พบประกาศ",
      robots: { index: false, follow: false },
    };
  }

  const meta = await getSafeMeta();
  const env = getServerEnv();
  const categoryName = meta.categories.find((c) => c.id === item.categoryId)?.nameTh ?? "";
  const dormName = item.dormBuildingId
    ? meta.dormBuildings.find((d) => d.id === item.dormBuildingId)?.nameTh ?? ""
    : "";
  const description = [categoryName, dormName].filter(Boolean).join(" · ");
  const canonicalUrl = `${env.NEXT_PUBLIC_WEB_BASE_URL}/items/${item.id}`;

  const cardVersion = computeOgCardVersion({
    title: item.title,
    priceThb: item.priceThb,
    categoryName,
    dormName,
  });

  const ogImageUrl =
    env.OG_USE_PRODUCT_PHOTO && item.coverImageBaseUrl
      ? `${item.coverImageBaseUrl}-full.webp`
      : `/og/items/${item.id}?v=${cardVersion}`;

  return {
    title: `${item.title} ${formatPriceThb(item.priceThb)}`,
    description,
    alternates: { canonical: canonicalUrl },
    openGraph: {
      title: `${item.title} ${formatPriceThb(item.priceThb)}`,
      description,
      url: canonicalUrl,
      images: [{ url: ogImageUrl, width: 1200, height: 630, alt: item.title }],
    },
    twitter: {
      card: "summary_large_image",
      title: `${item.title} ${formatPriceThb(item.priceThb)}`,
      description,
      images: [ogImageUrl],
    },
  };
}

async function ItemDetailContent({ params }: Pick<PageProps<"/items/[id]">, "params">) {
  const { id } = await params;
  const [view, meta] = await Promise.all([getCachedPublicItemView(id), getSafeMeta()]);

  if (!view) {
    notFound();
  }
  const { item, renderedAt } = view;
  const renderedDate = new Date(renderedAt);

  const category = meta.categories.find((c) => c.id === item.categoryId) ?? null;
  const dorm = item.dormBuildingId
    ? meta.dormBuildings.find((d) => d.id === item.dormBuildingId) ?? null
    : null;
  const dormById = new Map(meta.dormBuildings.map((d) => [d.id, d]));

  const moreFromDorm = dorm
    ? await getCachedMoreFromDorm(dorm.slug, item.id).catch((err) => {
        unstable_rethrow(err);
        return [];
      })
    : [];

  const sellerDisplayName = item.sellerName ?? "ผู้ขาย";

  return (
    <ItemViewerProvider itemId={item.id}>
      <ViewBeacon itemId={item.id} />

      <AppBar
        title="รายละเอียดสินค้า"
        backHref="/"
        rightSlot={
          <DetailMobileMenu
            item={{ id: item.id, title: item.title, priceThb: item.priceThb }}
          />
        }
      />

      <div className="mx-auto flex w-full max-w-[1244px] flex-col gap-6 px-4 pt-4 md:px-6 md:pt-7">
        {/* Desktop breadcrumb */}
        <nav
          aria-label="ตำแหน่งหน้า"
          className="hidden items-center gap-1.5 text-[15px] leading-[22px] text-text-muted md:flex"
        >
          <Link href="/" className="hover:text-primary transition-colors">
            หน้าแรก
          </Link>
          {category ? (
            <>
              <ChevronRight className="h-3.5 w-3.5 text-text-subtle" aria-hidden="true" />
              <Link
                href={`/c/${encodeURIComponent(category.slug)}`}
                className="hover:text-primary transition-colors"
              >
                {category.nameTh}
              </Link>
            </>
          ) : null}
          <ChevronRight className="h-3.5 w-3.5 text-text-subtle" aria-hidden="true" />
          <span className="max-w-[360px] truncate text-text">{item.title}</span>
        </nav>

        {/* Main 2-column split on desktop (760px / 444px), stacked on mobile */}
        <div className="grid grid-cols-1 gap-6 md:grid-cols-[minmax(0,1fr)_400px] lg:grid-cols-[minmax(0,760px)_444px] lg:gap-10">
          {/* Left column: photos + description */}
          <div className="flex min-w-0 flex-col gap-6">
            <PhotoGallery images={item.images} title={item.title} />

            {/* Mobile title/price block (desktop places this in right column) */}
            <div className="flex flex-col gap-2 md:hidden">
              <p className="text-[24px] leading-[32px] font-bold text-primary">
                {formatPriceThb(item.priceThb)}
              </p>
              <h1 className="wrap-anywhere text-[20px] leading-[30px] font-semibold text-text">
                {item.title}
              </h1>
              <div className="flex flex-wrap items-center gap-2 text-[13px] leading-[20px] text-text-muted">
                {category ? (
                  <Link href={`/c/${encodeURIComponent(category.slug)}`}>
                    <Badge tone="gray">{category.nameTh}</Badge>
                  </Link>
                ) : null}
                {dorm ? (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 text-text-subtle" aria-hidden="true" />
                    {dorm.nameTh}
                  </span>
                ) : null}
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5 text-text-subtle" aria-hidden="true" />
                  ลงเมื่อ {formatRelativeThaiTime(item.publishedAt, renderedDate)} ·{" "}
                  {formatTimeRemainingThai(item.expiresAt, renderedDate)}
                </span>
              </div>
            </div>

            {/* Description & tags card */}
            <section className="rounded-[16px] border border-border bg-surface p-5">
              <h2 className="text-[16px] leading-[24px] font-semibold text-text md:text-[17px] md:leading-[26px]">
                รายละเอียด
              </h2>
              {item.description ? (
                <p className="mt-2.5 whitespace-pre-line wrap-anywhere text-[15px] leading-[24px] text-text">
                  {item.description}
                </p>
              ) : (
                <p className="mt-2 text-[14px] leading-[22px] text-text-muted md:text-[15px] md:leading-[24px]">
                  ผู้ขายไม่ได้ระบุรายละเอียดเพิ่มเติม
                </p>
              )}

              {item.tags.length > 0 ? (
                <div className="mt-4 flex flex-wrap gap-2">
                  {item.tags.map((tag) => (
                    <Link
                      key={tag}
                      href={`/browse?tags=${encodeURIComponent(tag)}`}
                      className="rounded-[6px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    >
                      <Badge tone="pink" className="max-w-full wrap-anywhere hover:opacity-85 transition-opacity">
                        #{tag}
                      </Badge>
                    </Link>
                  ))}
                </div>
              ) : null}

              <p className="mt-4 border-t border-border pt-3 text-[12px] leading-[18px] text-text-subtle md:text-[15px] md:leading-[22px]">
                แสดงประกาศถึงวันที่ {formatThaiShortDate(item.expiresAt)}
              </p>
            </section>
          </div>

          {/* Right column: desktop header info, seller card, contact reveal */}
          <div className="flex min-w-0 flex-col gap-4">
            <div className="hidden rounded-[16px] border border-border bg-surface p-5 md:flex md:flex-col md:gap-3">
              <div className="flex items-start justify-between gap-3">
                <p className="text-[24px] leading-[32px] font-bold text-primary">
                  {formatPriceThb(item.priceThb)}
                </p>
                <div className="flex items-center gap-1.5">
                  <ReportDesktopButton />
                  <ShareButton
                    item={{ id: item.id, title: item.title, priceThb: item.priceThb }}
                  />
                </div>
              </div>
              <h1 className="wrap-anywhere text-[20px] leading-[30px] font-semibold text-text">
                {item.title}
              </h1>
              <div className="flex flex-wrap items-center gap-2 text-[15px] leading-[22px] text-text-muted">
                {category ? (
                  <Link href={`/c/${encodeURIComponent(category.slug)}`}>
                    <Badge tone="gray">{category.nameTh}</Badge>
                  </Link>
                ) : null}
                {dorm ? (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 text-text-subtle" aria-hidden="true" />
                    {dorm.nameTh}
                  </span>
                ) : null}
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5 text-text-subtle" aria-hidden="true" />
                  {formatRelativeThaiTime(item.publishedAt, renderedDate)} ·{" "}
                  {formatTimeRemainingThai(item.expiresAt, renderedDate)}
                </span>
              </div>
            </div>

            {/* Seller summary card (public name + uploaded avatar only) */}
            <section className="flex items-center gap-3.5 rounded-[16px] border border-border bg-surface p-4">
              <Avatar src={item.sellerAvatarUrl} name={sellerDisplayName} size={44} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] leading-[22px] font-semibold text-text md:leading-[24px]">
                  {sellerDisplayName}
                </p>
                {item.sellerVerified ? (
                  <p className="mt-0.5 inline-flex items-center gap-1 text-[12px] leading-[18px] font-medium text-primary md:text-[15px] md:leading-[22px]">
                    <BadgeCheck className="h-4 w-4" aria-hidden="true" />
                    <span>นิสิตจุฬาฯ ยืนยันแล้ว</span>
                  </p>
                ) : (
                  <p className="mt-0.5 text-[12px] leading-[18px] text-text-muted md:text-[15px] md:leading-[22px]">
                    สมาชิกตลาดหอ
                  </p>
                )}
              </div>
            </section>

            {/* Login-gated Contact Card */}
            <ContactCard itemId={item.id} />
            <ReportMobileFooter />
          </div>
        </div>

        {/* More from this dorm */}
        {dorm && moreFromDorm.length > 0 ? (
          <section className="mt-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[17px] leading-[26px] font-semibold text-text">
                ประกาศอื่นใน{dorm.nameTh}
              </h2>
              <Link
                href={`/browse?dorm=${encodeURIComponent(dorm.slug)}`}
                className="text-[13px] leading-[18px] font-medium text-primary hover:underline md:text-[15px] md:leading-[22px]"
              >
                ดูทั้งหมด
              </Link>
            </div>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
              {moreFromDorm.map((related) => (
                <ItemCard
                  key={related.id}
                  item={related}
                  dorm={related.dormBuildingId ? dormById.get(related.dormBuildingId) : null}
                  nowIso={renderedAt}
                />
              ))}
            </div>
          </section>
        ) : null}
      </div>
    </ItemViewerProvider>
  );
}

function ItemDetailFallback() {
  return (
    <div className="mx-auto grid w-full max-w-[1244px] grid-cols-1 gap-6 px-4 pt-6 md:grid-cols-[minmax(0,1fr)_400px] md:px-6">
      <Skeleton className="aspect-square w-full rounded-[16px] md:aspect-[4/3]" />
      <div className="flex flex-col gap-4">
        <Skeleton className="h-40 w-full rounded-[16px]" />
        <Skeleton className="h-20 w-full rounded-[16px]" />
        <Skeleton className="h-32 w-full rounded-[16px]" />
      </div>
    </div>
  );
}

export default function ItemDetailPage(props: PageProps<"/items/[id]">) {
  return (
    <MarketplaceShell hideMobileHeader showBottomNav={false}>
      <Suspense fallback={<ItemDetailFallback />}>
        <ItemDetailContent params={props.params} />
      </Suspense>
    </MarketplaceShell>
  );
}
