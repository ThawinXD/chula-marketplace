import type { Metadata } from "next";
import { Suspense } from "react";
import { MarketplaceShell } from "@/components/layout/marketplace-shell";
import { UnsubscribeCard } from "@/components/email/unsubscribe-card";
import { parseUnsubscribeParams } from "@/lib/email-unsubscribe";

export const metadata: Metadata = {
  title: "ยกเลิกรับอีเมล",
  robots: { index: false, follow: false },
  // The link carries a signed token: don't leak it to other sites through Referer.
  referrer: "no-referrer",
};

async function UnsubscribeContent({
  searchParams,
}: Pick<PageProps<"/email/unsubscribe">, "searchParams">) {
  // Only reads the link: unsubscribing waits for the button, because mail scanners open links.
  const request = parseUnsubscribeParams(await searchParams);
  return <UnsubscribeCard request={request} />;
}

export default function EmailUnsubscribePage(props: PageProps<"/email/unsubscribe">) {
  return (
    <MarketplaceShell showBottomNav={false}>
      <div className="flex justify-center px-4 pt-4 md:pt-12">
        <Suspense
          fallback={
            <div className="h-[320px] w-full max-w-[440px] rounded-[16px] border border-border bg-surface" />
          }
        >
          <UnsubscribeContent searchParams={props.searchParams} />
        </Suspense>
      </div>
    </MarketplaceShell>
  );
}
