import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { BrowseView } from "@/components/listings/browse-view";
import { MarketplaceShell } from "@/components/layout/marketplace-shell";
import { ItemCardSkeleton, Skeleton } from "@/components/ui/skeleton";
import { getSafeLatestBrowse, getSafeMeta } from "@/lib/cached-data";

export async function generateMetadata(props: PageProps<"/c/[slug]">): Promise<Metadata> {
  const { slug } = await props.params;
  const meta = await getSafeMeta();
  const category = meta.categories.find((c) => c.slug === slug);
  if (!category) {
    return { title: "หมวดหมู่" };
  }
  return {
    title: category.nameTh,
    description: `ประกาศมือสองหมวด${category.nameTh} บนตลาดหอ`,
  };
}

async function CategoryContent({ params }: Pick<PageProps<"/c/[slug]">, "params">) {
  const { slug } = await params;
  const [meta, { data, renderedAt, unavailable }] = await Promise.all([
    getSafeMeta(),
    getSafeLatestBrowse(slug),
  ]);

  const category = meta.categories.find((c) => c.slug === slug);
  if (meta.categories.length > 0 && !category) {
    notFound();
  }

  return (
    <BrowseView
      meta={meta}
      response={data}
      filters={{ category: slug }}
      heading={category?.nameTh ?? slug}
      nowIso={renderedAt}
      apiUnavailable={unavailable}
    />
  );
}

function CategoryFallback() {
  return (
    <div className="mx-auto w-full max-w-[1292px] px-4 pt-5 md:px-6 md:pt-7">
      <Skeleton className="mb-4 h-7 w-44" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 md:gap-6">
        {Array.from({ length: 8 }).map((_, i) => (
          <ItemCardSkeleton key={i} />
        ))}
      </div>
    </div>
  );
}

export default function CategoryPage(props: PageProps<"/c/[slug]">) {
  return (
    <MarketplaceShell>
      <Suspense fallback={<CategoryFallback />}>
        <CategoryContent params={props.params} />
      </Suspense>
    </MarketplaceShell>
  );
}
