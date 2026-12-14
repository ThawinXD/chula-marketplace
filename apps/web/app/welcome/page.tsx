import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { WelcomeForm } from "@/components/auth/welcome-form";
import { Skeleton } from "@/components/ui/skeleton";
import { getPolicyChanges } from "@/content/policy-changes";
import { requireAuth } from "@/lib/auth";
import { getSafeMeta } from "@/lib/cached-data";
import { sanitizeReturnTo } from "@/lib/format";

export const metadata: Metadata = {
  title: "รับทราบข้อกำหนด",
  robots: { index: false, follow: false },
};

async function WelcomeContent({
  searchParams,
}: Pick<PageProps<"/welcome">, "searchParams">) {
  const raw = await searchParams;
  const nextRaw = Array.isArray(raw.next) ? raw.next[0] : raw.next;
  const nextPath = sanitizeReturnTo(nextRaw, "/");

  const [{ me }, meta] = await Promise.all([
    requireAuth({ allowPolicyUnacked: true, nextPath }),
    getSafeMeta(),
  ]);

  if (!me.needsPolicyAck) {
    redirect(nextPath);
  }

  const isPolicyUpdate =
    me.ackedPolicyVersions.tos !== null || me.ackedPolicyVersions.privacy !== null;
  const summary = getPolicyChanges(meta.policyVersions.tos);

  return (
    <WelcomeForm
      isPolicyUpdate={isPolicyUpdate}
      nextPath={nextPath}
      policyDateLabel={summary.dateLabel}
      changes={summary.changes}
    />
  );
}

export default function WelcomePage(props: PageProps<"/welcome">) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto flex min-h-screen max-w-[520px] items-center px-4">
          <Skeleton className="h-[420px] w-full rounded-[24px]" />
        </div>
      }
    >
      <WelcomeContent searchParams={props.searchParams} />
    </Suspense>
  );
}
