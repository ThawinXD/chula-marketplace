"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { DesktopBrandPanel } from "@/components/auth/desktop-brand-panel";
import { SiteBanner } from "@/components/layout/site-banner";
import { Button } from "@/components/ui/button";
import { INTRO_STEPS } from "@/content/guide";
import { sanitizeReturnTo } from "@/lib/format";
import { GuideSteps } from "./guide-steps";

const STEP_PARAM = "step";

/** The step in the URL, 0-based; anything invalid is the first step. */
function stepFromUrl(raw: string | null): number {
  const step = Number(raw);
  return Number.isInteger(step) && step >= 1 && step <= INTRO_STEPS.length ? step - 1 : 0;
}

/**
 * The intro a new user sees once, right after accepting the policies. The step is in the URL and
 * each "next" adds a history entry, so the browser's or phone's Back goes back one step.
 */
export function IntroSteps() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const index = stepFromUrl(searchParams.get(STEP_PARAM));
  const nextPath = sanitizeReturnTo(searchParams.get("next"), "/");
  const step = INTRO_STEPS[index]!;
  const isFirst = index === 0;
  const isLast = index === INTRO_STEPS.length - 1;

  // After a step change, move focus to the new heading so that screen readers read it.
  const headingRef = useRef<HTMLHeadingElement>(null);
  const shownIndex = useRef(index);
  useEffect(() => {
    if (shownIndex.current === index) return;
    shownIndex.current = index;
    window.scrollTo?.(0, 0);
    headingRef.current?.focus({ preventScroll: true });
  }, [index]);

  function urlFor(target: number): string {
    const params = new URLSearchParams(window.location.search);
    params.set(STEP_PARAM, String(target + 1));
    return `${window.location.pathname}?${params.toString()}`;
  }

  function goForward() {
    if (isLast) {
      finish();
      return;
    }
    window.history.pushState({ introPushed: true }, "", urlFor(index + 1));
  }

  function goBack() {
    // Reuse the entry "next" came from, so Back and Forward stay in order. A step opened directly
    // from its URL has no such entry.
    if ((window.history.state as { introPushed?: boolean } | null)?.introPushed) {
      window.history.back();
    } else {
      window.history.replaceState(null, "", urlFor(index - 1));
    }
  }

  function finish() {
    router.replace(nextPath);
  }

  return (
    <div className="flex min-h-dvh flex-col bg-surface lg:flex-row lg:bg-bg">
      <DesktopBrandPanel />

      <div className="flex min-w-0 flex-1 flex-col">
        <SiteBanner />

        <main className="flex flex-1 flex-col lg:items-center lg:justify-center lg:px-8 lg:py-6">
          <div className="mx-auto flex w-full max-w-[520px] flex-1 flex-col px-6 pt-4 lg:mx-0 lg:min-h-[480px] lg:flex-none lg:rounded-[20px] lg:border lg:border-border lg:bg-surface lg:p-8">
            <div className="flex h-10 items-center justify-between gap-3">
              <p className="text-[13px] leading-[20px] text-text-muted md:text-[15px] md:leading-[22px]">
                {`ขั้นที่ ${index + 1} จาก ${INTRO_STEPS.length}`}
              </p>
              {isLast ? null : (
                <Button variant="ghost" size="sm" onClick={finish} className="-mr-3.5">
                  ข้าม
                </Button>
              )}
            </div>

            <div className="mt-1 flex gap-1.5" aria-hidden="true">
              {INTRO_STEPS.map((s, i) => (
                <span
                  key={s.title}
                  className={`h-1 flex-1 rounded-full ${i <= index ? "bg-primary" : "bg-border"}`}
                />
              ))}
            </div>

            <h1
              ref={headingRef}
              tabIndex={-1}
              className="mt-6 mb-5 text-[26px] leading-[36px] font-bold text-text outline-none"
            >
              {step.title}
            </h1>

            <GuideSteps steps={step.items} />

            <div className="sticky bottom-0 -mx-6 mt-auto flex gap-3 bg-surface px-6 pt-6 pb-[max(1.75rem,env(safe-area-inset-bottom))] lg:static lg:mx-0 lg:px-0 lg:pt-8 lg:pb-0">
              {isFirst ? null : (
                <Button variant="secondary" size="lg" onClick={goBack} className="flex-1">
                  ย้อนกลับ
                </Button>
              )}
              <Button variant="primary" size="lg" onClick={goForward} className="flex-1">
                {isLast ? "เริ่มใช้งาน" : "ต่อไป"}
              </Button>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
