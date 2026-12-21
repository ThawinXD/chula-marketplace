import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { LIMITS, UuidSchema } from "@chula-marketplace/shared";
import { ImageResponse } from "next/og";
import { getCachedMeta, getCachedPublicItem } from "@/lib/cached-data";
import { getServerEnv } from "@/lib/env";
import { clipThaiTitle, formatPriceThb } from "@/lib/format";
import { ListingOgCard, ListingOgPhotoCard, OG_PHOTO_AREA, loadOgFonts } from "@/lib/og-card";
import { fetchOgPhotoDataUrl } from "@/lib/og-photo";
import { renderOgCardTextImages } from "@/lib/og-text";

const TEXT_CARD_CACHE_CONTROL = "public, max-age=300, s-maxage=300, stale-while-revalidate=86400";
// No stale-while-revalidate: once a listing ends, a cached photo card may be
// served for at most this long by the CDN before the default image replaces it.
const PHOTO_CARD_CACHE_CONTROL = "public, max-age=300, s-maxage=300";

async function defaultOgResponse(): Promise<Response> {
  try {
    const bytes = await readFile(join(process.cwd(), "public", "og-default.png"));
    return new Response(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "public, max-age=300, s-maxage=300",
      },
    });
  } catch {
    const [fonts, textImages] = await Promise.all([
      loadOgFonts(),
      renderOgCardTextImages("text", {
        title: "ตลาดซื้อขายของมือสองนิสิตหอพักจุฬาฯ",
        place: "ง่าย ปลอดภัย ไม่มีค่าธรรมเนียม",
      }),
    ]);
    const env = getServerEnv();
    return new ImageResponse(
      <ListingOgCard
        title="ตลาดซื้อขายของมือสองนิสิตหอพักจุฬาฯ"
        price="ตลาดหอ"
        place="ง่าย ปลอดภัย ไม่มีค่าธรรมเนียม"
        host={new URL(env.NEXT_PUBLIC_WEB_BASE_URL).host}
        {...textImages}
      />,
      {
        width: 1200,
        height: 630,
        fonts,
        headers: {
          "Cache-Control": "public, max-age=300, s-maxage=300",
        },
      },
    );
  }
}

export async function GET(
  _request: Request,
  context: RouteContext<"/og/items/[id]">,
): Promise<Response> {
  const { id } = await context.params;
  if (!UuidSchema.safeParse(id).success) {
    return defaultOgResponse();
  }

  const item = await getCachedPublicItem(id).catch(() => null);
  // Expiry doesn't invalidate the cached item, so check it here: once a listing
  // has expired, its card (and photo) is never rendered from a stale entry.
  if (!item || (item.expiresAt && Date.parse(item.expiresAt) <= Date.now())) {
    return defaultOgResponse();
  }

  const env = getServerEnv();
  const coverBaseUrl = item.coverImageBaseUrl || item.images?.[0]?.baseUrl || "";
  const [meta, fonts, photoDataUrl] = await Promise.all([
    getCachedMeta().catch(() => null),
    loadOgFonts(),
    env.OG_USE_PRODUCT_PHOTO && coverBaseUrl
      ? fetchOgPhotoDataUrl(`${coverBaseUrl}-full.webp`, {
          imageBaseUrl: env.NEXT_PUBLIC_IMG_BASE,
          width: OG_PHOTO_AREA.width,
          height: OG_PHOTO_AREA.height,
        })
      : Promise.resolve(null),
  ]);

  const categoryName = meta?.categories.find((c) => c.id === item.categoryId)?.nameTh ?? "";
  const dormName = item.dormBuildingId
    ? meta?.dormBuildings.find((d) => d.id === item.dormBuildingId)?.nameTh ?? ""
    : "";
  const cardProps = {
    title: clipThaiTitle(item.title, LIMITS.ogTitleMaxChars),
    price: formatPriceThb(item.priceThb),
    place: [categoryName, dormName].filter(Boolean).join(" · "),
    host: new URL(env.NEXT_PUBLIC_WEB_BASE_URL).host,
  };
  const textImages = await renderOgCardTextImages(photoDataUrl ? "photo" : "text", {
    title: cardProps.title,
    place: cardProps.place,
  });

  return new ImageResponse(
    photoDataUrl ? (
      <ListingOgPhotoCard {...cardProps} {...textImages} photoDataUrl={photoDataUrl} />
    ) : (
      <ListingOgCard {...cardProps} {...textImages} />
    ),
    {
      width: 1200,
      height: 630,
      fonts,
      headers: {
        "Cache-Control": photoDataUrl ? PHOTO_CARD_CACHE_CONTROL : TEXT_CARD_CACHE_CONTROL,
      },
    },
  );
}
