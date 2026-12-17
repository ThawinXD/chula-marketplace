import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { WelcomeForm } from "@/components/auth/welcome-form";
import { Skeleton } from "@/components/ui/skeleton";
import { getPolicyChanges, latestPolicyVersion } from "@/content/policy-changes";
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
  const summary = getPolicyChanges(latestPolicyVersion(meta.policyVersions) ?? meta.policyVersions.tos);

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
        <div className="flex min-h-dvh flex-col bg-bg lg:flex-row">
          <div className="hidden bg-primary-soft lg:block lg:w-[44.444%] lg:min-w-[380px] lg:max-w-[640px] lg:shrink-0" />
          <div className="flex flex-1 flex-col px-6 pt-8 pb-6 lg:items-center lg:justify-center lg:px-8 lg:py-12">
            <Skeleton className="mx-auto h-[520px] w-full max-w-[520px] rounded-[20px]" />
          </div>
        </div>
      }
    >
      <WelcomeContent searchParams={props.searchParams} />
    </Suspense>
  );
}
