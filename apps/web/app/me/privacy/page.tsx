import type { Metadata } from "next";
import { io } from "next/cache";
import { Suspense } from "react";
import { AccountShell } from "@/components/account/account-nav";
import { PrivacyClient } from "@/components/account/privacy-client";
import { requireAuth } from "@/lib/auth";
import { getSafeMeta } from "@/lib/cached-data";
import { PrivacySkeleton } from "./loading";

export const metadata: Metadata = {
  title: "ข้อมูลและความเป็นส่วนตัว",
  robots: { index: false, follow: false },
};

async function PrivacyContent({
  searchParams,
}: Pick<PageProps<"/me/privacy">, "searchParams">) {
  const raw = await searchParams;
  const deleteParam = Array.isArray(raw.delete) ? raw.delete[0] : raw.delete;
  const reauthParam = Array.isArray(raw.reauth) ? raw.reauth[0] : raw.reauth;

  const [{ me }, meta] = await Promise.all([
    requireAuth({ allowPolicyUnacked: true, nextPath: "/me/privacy" }),
    getSafeMeta(),
  ]);
  await io();

  return (
    <PrivacyClient
      me={me}
      meta={meta}
      initialDeleteOpen={deleteParam === "1"}
      reauthMismatch={reauthParam === "mismatch"}
    />
  );
}

export default function PrivacyPage(props: PageProps<"/me/privacy">) {
  return (
    <AccountShell appBarTitle="ข้อมูลและความเป็นส่วนตัว" appBarBackHref="/me">
      <Suspense fallback={<PrivacySkeleton />}>
        <PrivacyContent searchParams={props.searchParams} />
      </Suspense>
    </AccountShell>
  );
}
