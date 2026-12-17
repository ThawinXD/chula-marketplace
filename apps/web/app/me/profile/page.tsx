import type { Metadata } from "next";
import { io } from "next/cache";
import { Suspense } from "react";
import { AccountShell } from "@/components/account/account-nav";
import { ProfileForm } from "@/components/account/profile-form";
import { requireAuth } from "@/lib/auth";
import { getSafeMeta } from "@/lib/cached-data";
import { ProfileSkeleton } from "./loading";

export const metadata: Metadata = {
  title: "แก้ไขโปรไฟล์",
  robots: { index: false, follow: false },
};

async function ProfileContent() {
  const [{ me }, meta] = await Promise.all([
    requireAuth({ nextPath: "/me/profile" }),
    getSafeMeta(),
  ]);
  await io();

  return <ProfileForm me={me} meta={meta} />;
}

export default function ProfilePage() {
  return (
    <AccountShell appBarTitle="แก้ไขโปรไฟล์" appBarBackHref="/me" mobileFlush>
      <Suspense fallback={<ProfileSkeleton />}>
        <ProfileContent />
      </Suspense>
    </AccountShell>
  );
}
