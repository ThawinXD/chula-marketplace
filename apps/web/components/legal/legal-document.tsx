"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { AppBar } from "@/components/layout/app-bar";
import type { LegalContent } from "@/content/legal/terms";
import { PUBLIC_ENV } from "@/lib/public-env";

export function LegalDocument({
  activeTab,
  contentByLang,
}: {
  activeTab: "terms" | "privacy";
  contentByLang: Record<"th" | "en", LegalContent>;
}) {
  const [lang, setLang] = useState<"th" | "en">("th");
  const content = contentByLang[lang];

  return (
    <>
      <AppBar title={content.title} backHref="/" />

      <div className="mx-auto w-full max-w-[1104px] px-4 pt-5 md:px-6 md:pt-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="hidden text-[26px] leading-[36px] font-bold text-text md:block">
              {content.title}
            </h1>
            <p className="text-[13px] leading-[20px] text-text-muted md:text-[15px] md:leading-[22px]">
              {content.versionLabel}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {/* Document switcher */}
            <div className="inline-flex rounded-[10px] border border-border bg-surface p-0.5 text-[13px] font-medium md:text-[15px] md:leading-[22px]">
              <Link
                href="/legal/terms"
                className={[
                  "rounded-[8px] px-3 py-1.5 transition-colors",
                  activeTab === "terms"
                    ? "bg-primary-soft text-primary"
                    : "text-text-muted hover:text-text",
                ].join(" ")}
              >
                {lang === "th" ? "ข้อกำหนด" : "Terms"}
              </Link>
              <Link
                href="/legal/privacy"
                className={[
                  "rounded-[8px] px-3 py-1.5 transition-colors",
                  activeTab === "privacy"
                    ? "bg-primary-soft text-primary"
                    : "text-text-muted hover:text-text",
                ].join(" ")}
              >
                {lang === "th" ? "ความเป็นส่วนตัว" : "Privacy"}
              </Link>
            </div>

            {/* Language toggle */}
            <div
              role="group"
              aria-label="เลือกภาษา"
              className="inline-flex rounded-[10px] border border-border bg-surface p-0.5 text-[13px] font-medium md:text-[15px] md:leading-[22px]"
            >
              <button
                type="button"
                onClick={() => setLang("th")}
                className={[
                  "rounded-[8px] px-2.5 py-1.5 transition-colors cursor-pointer",
                  lang === "th" ? "bg-text text-on-primary" : "text-text-muted hover:text-text",
                ].join(" ")}
              >
                ไทย
              </button>
              <button
                type="button"
                onClick={() => setLang("en")}
                className={[
                  "rounded-[8px] px-2.5 py-1.5 transition-colors cursor-pointer",
                  lang === "en" ? "bg-text text-on-primary" : "text-text-muted hover:text-text",
                ].join(" ")}
              >
                English
              </button>
            </div>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-8 md:grid-cols-[240px_minmax(0,1fr)]">
          {/* Desktop table of contents */}
          <aside className="hidden md:block">
            <nav
              aria-label="สารบัญ"
              className="sticky top-24 flex flex-col gap-1 rounded-[16px] border border-border bg-surface p-3"
            >
              {content.sections.map((section) => (
                <a
                  key={section.id}
                  href={`#${section.id}`}
                  className="rounded-[8px] px-2.5 py-1.5 text-[15px] leading-[22px] text-text-muted hover:bg-surface-muted hover:text-text transition-colors"
                >
                  {section.heading}
                </a>
              ))}
            </nav>
          </aside>

          {/* Main legal body */}
          <div className="flex flex-col gap-5">
            {/* Quick summary box */}
            <section className="rounded-[16px] border border-primary/20 bg-primary-soft/50 p-5">
              <h2 className="text-[16px] leading-[24px] font-semibold text-primary md:text-[17px] md:leading-[26px]">
                {content.summaryTitle}
              </h2>
              <ul className="mt-2.5 list-disc space-y-1.5 pl-5 text-[14px] leading-[22px] text-text md:text-[15px] md:leading-[24px]">
                {content.summaryPoints.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
              <p className="mt-3 text-[12px] leading-[18px] text-text-muted md:text-[15px] md:leading-[22px]">
                {content.summaryNote}
              </p>
            </section>

            {/* Full sections */}
            <article className="flex flex-col gap-6 rounded-[16px] border border-border bg-surface p-5 md:p-7">
              {content.sections.map((section) => (
                <section key={section.id} id={section.id} className="scroll-mt-24">
                  <h2 className="text-[17px] leading-[26px] font-semibold text-text">
                    {section.heading}
                  </h2>
                  <div className="mt-2 space-y-2.5 text-[15px] leading-[24px] text-text">
                    {section.paragraphs.map((para) => (
                      <p key={para}>{para}</p>
                    ))}
                    {section.contactLabel && PUBLIC_ENV.contactEmail ? (
                      <p>
                        {section.contactLabel}{" "}
                        <a
                          href={`mailto:${PUBLIC_ENV.contactEmail}`}
                          className="font-medium text-primary hover:underline wrap-anywhere"
                        >
                          {PUBLIC_ENV.contactEmail}
                        </a>
                      </p>
                    ) : null}
                  </div>
                </section>
              ))}
            </article>

            {/* Cross-link card */}
            <Link
              href={content.crossLink.href}
              className="flex items-center justify-between gap-4 rounded-[16px] border border-border bg-surface p-5 hover:border-primary/40 transition-colors"
            >
              <div>
                <p className="text-[15px] leading-[22px] font-semibold text-text md:leading-[24px]">
                  {content.crossLink.title}
                </p>
                <p className="mt-0.5 text-[13px] leading-[20px] text-text-muted md:text-[15px] md:leading-[22px]">
                  {content.crossLink.description}
                </p>
              </div>
              <ChevronRight className="h-5 w-5 shrink-0 text-text-subtle" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </>
  );
}
