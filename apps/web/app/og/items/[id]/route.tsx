import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { LIMITS } from "@chula-marketplace/shared";
import { ImageResponse } from "next/og";
import { getCachedMeta, getCachedPublicItem } from "@/lib/cached-data";
import { getServerEnv } from "@/lib/env";
import { clipThaiTitle, formatPriceThb } from "@/lib/format";
import { ListingOgCard, loadOgFonts } from "@/lib/og-card";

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
    const fonts = await loadOgFonts();
    const env = getServerEnv();
    return new ImageResponse(
      <ListingOgCard
        title="ตลาดซื้อขายของมือสองนิสิตหอพักจุฬาฯ"
        price="ตลาดหอ"
        place="ง่าย ปลอดภัย ไม่มีค่าธรรมเนียม"
        host={new URL(env.NEXT_PUBLIC_WEB_BASE_URL).host}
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

  const item = await getCachedPublicItem(id).catch(() => null);
  if (!item) {
    return defaultOgResponse();
  }

  const [meta, fonts] = await Promise.all([
    getCachedMeta().catch(() => null),
    loadOgFonts(),
  ]);

  const categoryName = meta?.categories.find((c) => c.id === item.categoryId)?.nameTh ?? "";
  const dormName = item.dormBuildingId
    ? meta?.dormBuildings.find((d) => d.id === item.dormBuildingId)?.nameTh ?? ""
    : "";
  const place = [categoryName, dormName].filter(Boolean).join(" · ");
  const env = getServerEnv();
  const host = new URL(env.NEXT_PUBLIC_WEB_BASE_URL).host;

  return new ImageResponse(
    <ListingOgCard
      title={clipThaiTitle(item.title, LIMITS.ogTitleMaxChars)}
      price={formatPriceThb(item.priceThb)}
      place={place}
      host={host}
    />,
    {
      width: 1200,
      height: 630,
      fonts,
      headers: {
        "Cache-Control": "public, max-age=300, s-maxage=300, stale-while-revalidate=86400",
      },
    },
  );
}
