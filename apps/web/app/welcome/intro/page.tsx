import type { Metadata } from "next";
import { Suspense } from "react";
import { IntroSteps } from "@/components/guide/intro-steps";
import { GUIDE_TITLE } from "@/content/guide";

export const metadata: Metadata = {
  title: GUIDE_TITLE,
  robots: { index: false, follow: false },
};

/** Shown once, after a new user accepts the policies (see acknowledgePoliciesAction). */
export default function IntroPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-surface lg:bg-bg" />}>
      <IntroSteps />
    </Suspense>
  );
}
