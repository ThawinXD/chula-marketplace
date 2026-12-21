import { UuidSchema, type ItemDetail, type Lookup } from "@chula-marketplace/shared";
import { BadgeCheck, ChevronRight, Clock } from "lucide-react";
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
} from "@/components/listings/item-viewer-context";
import { PhotoGallery } from "@/components/listings/photo-gallery";
import { ShareButton } from "@/components/listings/share-button";
import { ViewBeacon } from "@/components/listings/view-beacon";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  getCachedMoreFromDorm,
  getCachedPublicItemView,
  getSafeMeta,
} from "@/lib/cached-data";
import { getServerEnv } from "@/lib/env";
import {
  formatPriceThb,
  formatRelativeThaiTime,
  formatTimeRemainingThai,
} from "@/lib/format";
import { computeOgCardVersion } from "@/lib/og-version";

function isItemExpiredAt(item: Pick<ItemDetail, "expiresAt">, referenceIso: string): boolean {
  if (!item.expiresAt) return false;
  const expiresMs = Date.parse(item.expiresAt);
  const referenceMs = Date.parse(referenceIso);
  return Number.isFinite(expiresMs) && Number.isFinite(referenceMs) && expiresMs <= referenceMs;
}

export async function generateMetadata(props: PageProps<"/items/[id]">): Promise<Metadata> {
  const { id } = await props.params;
  if (!UuidSchema.safeParse(id).success) {
    return {
      title: "ไม่พบประกาศ",
      robots: { index: false, follow: false },
    };
  }
  const view = await getCachedPublicItemView(id).catch((err) => {
    unstable_rethrow(err);
    return null;
  });
  if (!view || isItemExpiredAt(view.item, view.renderedAt)) {
    return {
      title: "ไม่พบประกาศ",
      robots: { index: false, follow: false },
    };
  }
  const { item } = view;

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
    coverImage: env.OG_USE_PRODUCT_PHOTO
      ? item.coverImageBaseUrl || item.images?.[0]?.baseUrl || ""
      : "",
  });

  // Always the generated 1200x630 card, never the stored photo itself.
  const ogImageUrl = `/og/items/${item.id}?v=${cardVersion}`;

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

function ItemSummaryContent({
  itemId,
  title,
  priceThb,
  publishedAt,
  expiresAt,
  renderedDate,
  category,
  dorm,
  showDesktopActions,
}: {
  itemId: string;
  title: string;
  priceThb: number;
  publishedAt: string;
  expiresAt: string;
  renderedDate: Date;
  category: Lookup | null;
  dorm: Lookup | null;
  showDesktopActions?: boolean;
}) {
  return (
    <>
      <div className="flex flex-wrap items-center gap-1.5">
        {category ? (
          <Link href={`/c/${encodeURIComponent(category.slug)}`}>
            <Badge tone="gray">{category.nameTh}</Badge>
          </Link>
        ) : null}
        {dorm ? (
          <Link href={`/browse?dorm=${encodeURIComponent(dorm.slug)}`}>
            <Badge tone="blue">{dorm.nameTh}</Badge>
          </Link>
        ) : null}
      </div>

      <h1 className="wrap-anywhere text-[20px] leading-[30px] font-semibold text-text">
        {title}
      </h1>

      <p className="text-[24px] leading-[32px] font-bold text-primary">
        {formatPriceThb(priceThb)}
      </p>

      <p className="flex flex-wrap items-center gap-1.5 text-[12px] leading-[18px] text-text-muted md:text-[15px] md:leading-[22px]">
        <Clock className="h-4 w-4 shrink-0 text-text-subtle" aria-hidden="true" />
        <span>
          ลงประกาศ {formatRelativeThaiTime(publishedAt, renderedDate)} ·{" "}
          {formatTimeRemainingThai(expiresAt, renderedDate)}
        </span>
      </p>

      {showDesktopActions ? (
        <div className="flex items-center gap-2 pt-1.5">
          <ShareButton
            item={{ id: itemId, title, priceThb }}
            variant="secondary"
            className="h-10 rounded-[10px] px-3.5 text-[15px] font-medium"
          />
          <ReportDesktopButton />
        </div>
      ) : null}
    </>
  );
}

function SellerSummaryContent({
  avatarUrl,
  displayName,
  verified,
}: {
  avatarUrl: string | null;
  displayName: string;
  verified: boolean;
}) {
  return (
    <div className="flex items-center gap-3">
      <Avatar src={avatarUrl} name={displayName} size={44} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] leading-[24px] font-medium text-text">
          {displayName}
        </p>
        {verified ? (
          <p className="mt-0.5 inline-flex items-center gap-1 text-[12px] leading-[18px] text-primary md:text-[15px] md:leading-[22px]">
            <BadgeCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>นิสิตจุฬาฯ ยืนยันแล้ว</span>
          </p>
        ) : (
          <p className="mt-0.5 text-[12px] leading-[18px] text-text-muted md:text-[15px] md:leading-[22px]">
            สมาชิกตลาดหอ
          </p>
        )}
      </div>
    </div>
  );
}

async function ItemDetailContent({ params }: Pick<PageProps<"/items/[id]">, "params">) {
  const { id } = await params;
  if (!UuidSchema.safeParse(id).success) {
    notFound();
  }
  const [view, meta] = await Promise.all([getCachedPublicItemView(id), getSafeMeta()]);

  if (!view || isItemExpiredAt(view.item, view.renderedAt)) {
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
        title=""
        borderless
        backHref="/"
        rightSlot={
          <DetailMobileMenu
            item={{ id: item.id, title: item.title, priceThb: item.priceThb }}
          />
        }
      />

      {/* Bottom padding on mobile keeps the end of the page clear of the pinned action bar */}
      <div className="mx-auto flex w-full max-w-[1292px] flex-col gap-2 pb-[calc(7rem+env(safe-area-inset-bottom))] md:gap-6 md:px-6 md:pt-6 md:pb-0">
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

        {/* Main 2-column split on desktop (760px / 444px), stacked full-width blocks on mobile */}
        <div className="grid grid-cols-1 gap-2 md:grid-cols-[minmax(0,1fr)_380px] md:gap-8 lg:grid-cols-[minmax(0,760px)_444px] lg:gap-10">
          {/* Left column: photos, mobile header/seller, description */}
          <div className="flex min-w-0 flex-col gap-2 md:gap-6">
            <PhotoGallery images={item.images} title={item.title} />

            {/* Mobile title/badges/price block */}
            <section className="flex flex-col gap-2 bg-surface p-4 md:hidden">
              <ItemSummaryContent
                itemId={item.id}
                title={item.title}
                priceThb={item.priceThb}
                publishedAt={item.publishedAt}
                expiresAt={item.expiresAt}
                renderedDate={renderedDate}
                category={category}
                dorm={dorm}
              />
            </section>

            {/* Mobile seller row */}
            <section className="bg-surface p-4 md:hidden">
              <SellerSummaryContent
                avatarUrl={item.sellerAvatarUrl}
                displayName={sellerDisplayName}
                verified={item.sellerVerified}
              />
            </section>

            {/* Description & tags */}
            <section className="flex flex-col gap-2 bg-surface p-4 md:gap-3 md:rounded-[16px] md:border md:border-border md:p-6">
              <h2 className="text-[17px] leading-[26px] font-semibold text-text">รายละเอียด</h2>
              {item.description ? (
                <p className="whitespace-pre-line wrap-anywhere text-[15px] leading-[24px] text-text">
                  {item.description}
                </p>
              ) : (
                <p className="text-[14px] leading-[22px] text-text-muted md:text-[15px] md:leading-[24px]">
                  ผู้ขายไม่ได้ระบุรายละเอียดเพิ่มเติม
                </p>
              )}

              {item.tags.length > 0 ? (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {item.tags.map((tag) => (
                    <Link
                      key={tag}
                      href={`/browse?tags=${encodeURIComponent(tag)}`}
                      className="rounded-[6px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                    >
                      <Badge tone="gray" className="max-w-full wrap-anywhere hover:opacity-85 transition-opacity">
                        #{tag}
                      </Badge>
                    </Link>
                  ))}
                </div>
              ) : null}
            </section>
          </div>

          {/* Right column: desktop header info, desktop seller card, contact card (and the mobile action bar) */}
          <div className="flex min-w-0 flex-col md:gap-4">
            <div className="hidden rounded-[16px] border border-border bg-surface p-6 md:flex md:flex-col md:gap-2.5">
              <ItemSummaryContent
                itemId={item.id}
                title={item.title}
                priceThb={item.priceThb}
                publishedAt={item.publishedAt}
                expiresAt={item.expiresAt}
                renderedDate={renderedDate}
                category={category}
                dorm={dorm}
                showDesktopActions
              />
            </div>

            <section className="hidden rounded-[16px] border border-border bg-surface p-5 md:block">
              <SellerSummaryContent
                avatarUrl={item.sellerAvatarUrl}
                displayName={sellerDisplayName}
                verified={item.sellerVerified}
              />
            </section>

            <ContactCard
              itemId={item.id}
              seller={{
                displayName: sellerDisplayName,
                avatarUrl: item.sellerAvatarUrl,
                verified: item.sellerVerified,
              }}
            />
          </div>
        </div>

        {/* More from this dorm */}
        {dorm && moreFromDorm.length > 0 ? (
          <section className="flex flex-col gap-3 px-4 py-4 md:mt-4 md:gap-4 md:p-0">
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
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-6">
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
    <div className="mx-auto grid w-full max-w-[1292px] grid-cols-1 gap-6 px-4 pt-6 md:grid-cols-[minmax(0,1fr)_400px] md:px-6 lg:grid-cols-[minmax(0,760px)_444px]">
      <Skeleton className="aspect-[6/5] w-full rounded-[16px] md:aspect-[4/3]" />
      <div className="flex flex-col gap-4">
        <Skeleton className="h-52 w-full rounded-[16px]" />
        <Skeleton className="h-24 w-full rounded-[16px]" />
        <Skeleton className="h-56 w-full rounded-[16px]" />
      </div>
    </div>
  );
}

export default function ItemDetailPage(props: PageProps<"/items/[id]">) {
  return (
    <MarketplaceShell hideMobileHeader showBottomNav={false} mobileFlush>
      <Suspense fallback={<ItemDetailFallback />}>
        <ItemDetailContent params={props.params} />
      </Suspense>
    </MarketplaceShell>
  );
}
