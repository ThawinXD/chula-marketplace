"use client";

import {
  Ban,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  Eye,
  FileText,
  Info,
  ShieldCheck,
  Tag,
  Trash2,
  User,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { AppBar } from "@/components/layout/app-bar";
import type { LegalBlock, LegalContent, LegalIcon } from "@/content/legal/terms";
import { PUBLIC_ENV } from "@/lib/public-env";

type Lang = "th" | "en";
type DocTab = "terms" | "privacy";

const ICONS: Record<LegalIcon, LucideIcon> = {
  user: User,
  tag: Tag,
  info: Info,
  ban: Ban,
  clock: Clock,
  trash: Trash2,
  "file-text": FileText,
  download: Download,
  eye: Eye,
  "shield-check": ShieldCheck,
};

const UI: Record<
  Lang,
  {
    home: string;
    breadcrumb: string;
    documents: string;
    onThisPage: string;
    toc: string;
    language: string;
    shortTabs: Record<DocTab, string>;
    longTabs: Record<DocTab, string>;
  }
> = {
  th: {
    home: "หน้าแรก",
    breadcrumb: "ตำแหน่งหน้า",
    documents: "เอกสาร",
    onThisPage: "ในหน้านี้",
    toc: "สารบัญ",
    language: "เลือกภาษา",
    shortTabs: { terms: "ข้อกำหนด", privacy: "ความเป็นส่วนตัว" },
    longTabs: { terms: "ข้อกำหนดการใช้งาน", privacy: "ประกาศความเป็นส่วนตัว" },
  },
  en: {
    home: "Home",
    breadcrumb: "Breadcrumb",
    documents: "Documents",
    onThisPage: "On this page",
    toc: "Contents",
    language: "Language",
    shortTabs: { terms: "Terms", privacy: "Privacy" },
    longTabs: { terms: "Terms of Service", privacy: "Privacy Notice" },
  },
};

const TABS: { id: DocTab; href: string }[] = [
  { id: "terms", href: "/legal/terms" },
  { id: "privacy", href: "/legal/privacy" },
];

const DESKTOP_QUERY = "(min-width: 768px)";

function subscribeToDesktop(onChange: () => void) {
  if (typeof window.matchMedia !== "function") return () => {};
  const mq = window.matchMedia(DESKTOP_QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

/** Desktop (md and up) shows every section open; below that, sections are an accordion. */
function useIsDesktop() {
  return useSyncExternalStore(
    subscribeToDesktop,
    () => typeof window.matchMedia === "function" && window.matchMedia(DESKTOP_QUERY).matches,
    () => false,
  );
}

/** Distance from the top of the viewport at which a section counts as the one being read. */
const ACTIVE_OFFSET = 120;

export function LegalDocument({
  activeTab,
  contentByLang,
}: {
  activeTab: DocTab;
  contentByLang: Record<Lang, LegalContent>;
}) {
  const [lang, setLang] = useState<Lang>("th");
  const content = contentByLang[lang];
  const ui = UI[lang];
  const isDesktop = useIsDesktop();

  // Section ids are the same in both languages.
  const sectionIds = contentByLang.th.sections.map((s) => s.id);
  const sectionKey = sectionIds.join(" ");
  const firstId = sectionIds[0] ?? "";

  const [openIds, setOpenIds] = useState<ReadonlySet<string>>(() => new Set([firstId]));
  const [activeId, setActiveId] = useState(firstId);

  // A deep link (#section-id) opens that section and scrolls to it, on load and on hash changes.
  useEffect(() => {
    const ids = sectionKey.split(" ");
    let frame = 0;
    function openFromHash() {
      let id = "";
      try {
        id = decodeURIComponent(window.location.hash.slice(1));
      } catch {
        return;
      }
      if (!ids.includes(id)) return;
      setOpenIds((prev) => (prev.has(id) ? prev : new Set(prev).add(id)));
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        document.getElementById(id)?.scrollIntoView?.({ block: "start" });
      });
    }
    const initial = requestAnimationFrame(openFromHash);
    window.addEventListener("hashchange", openFromHash);
    return () => {
      cancelAnimationFrame(initial);
      cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", openFromHash);
    };
  }, [sectionKey]);

  // Desktop table of contents highlights the section being read.
  useEffect(() => {
    if (!isDesktop) return;
    const ids = sectionKey.split(" ");
    let frame = 0;
    function update() {
      frame = 0;
      let current = ids[0] ?? "";
      for (const id of ids) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= ACTIVE_OFFSET) current = id;
      }
      const atBottom =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      if (atBottom) current = ids[ids.length - 1] ?? current;
      setActiveId(current);
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(update);
    }
    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [isDesktop, sectionKey]);

  function setSectionOpen(id: string, open: boolean) {
    setOpenIds((prev) => {
      if (prev.has(id) === open) return prev;
      const next = new Set(prev);
      if (open) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  const CrossLinkIcon = ICONS[content.crossLink.icon];

  return (
    <>
      <AppBar title={content.title} backHref="/" />

      <div className="mx-auto flex w-full max-w-[1152px] flex-col gap-4 px-4 pt-4 md:gap-6 md:px-6 md:pt-7 md:pb-8">
        {/* Desktop breadcrumb */}
        <nav
          aria-label={ui.breadcrumb}
          className="hidden items-center gap-1.5 text-[15px] leading-[22px] md:flex"
        >
          <Link href="/" className="text-text-muted transition-colors hover:text-primary">
            {ui.home}
          </Link>
          <ChevronRight className="h-3.5 w-3.5 text-text-subtle" aria-hidden="true" />
          <span aria-current="page" className="text-text">
            {content.title}
          </span>
        </nav>

        {/* Title, version and language */}
        <div className="flex items-center justify-between gap-3 md:items-end">
          <div className="min-w-0">
            <h1 className="hidden text-[26px] leading-[36px] font-bold text-text md:block">
              {content.title}
            </h1>
            <p className="text-[12px] leading-[18px] text-text-muted md:mt-1.5 md:text-[15px] md:leading-[22px]">
              <span className="md:hidden">{content.versionLabel}</span>
              <span className="hidden md:inline">{content.versionLabelLong}</span>
            </p>
          </div>

          <div
            role="group"
            aria-label={ui.language}
            className="inline-flex shrink-0 gap-0.5 rounded-[10px] bg-surface-muted p-[3px] text-[13px] leading-[18px] font-medium md:text-[15px] md:leading-[22px]"
          >
            {(["th", "en"] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={lang === value}
                onClick={() => setLang(value)}
                className={[
                  "cursor-pointer rounded-[8px] px-3 py-[5px] transition-colors",
                  lang === value
                    ? "bg-surface text-text shadow-[0_1px_2px_rgba(30,26,29,0.08)]"
                    : "text-text-muted hover:text-text",
                ].join(" ")}
              >
                {value === "th" ? "ไทย" : "English"}
              </button>
            ))}
          </div>
        </div>

        {/* Document switcher: segmented control on mobile, underline tabs on desktop */}
        <nav aria-label={ui.documents}>
          <ul className="flex gap-0.5 rounded-[12px] bg-surface-muted p-[3px] md:gap-7 md:rounded-none md:border-b md:border-border md:bg-transparent md:p-0">
            {TABS.map((tab) => {
              const current = tab.id === activeTab;
              return (
                <li key={tab.id} className="flex-1 md:flex-none">
                  <Link
                    href={tab.href}
                    aria-current={current ? "page" : undefined}
                    className={[
                      "block rounded-[10px] p-2 text-center text-[13px] leading-[18px] font-medium transition-colors",
                      "md:-mb-px md:rounded-none md:border-b-2 md:px-0 md:pt-1 md:pb-3 md:text-left md:text-[15px] md:leading-[24px]",
                      current
                        ? "bg-surface text-text shadow-[0_1px_2px_rgba(30,26,29,0.08)] md:border-primary md:bg-transparent md:text-primary md:shadow-none"
                        : "text-text-muted hover:text-text md:border-transparent md:font-normal",
                    ].join(" ")}
                  >
                    <span className="md:hidden">{ui.shortTabs[tab.id]}</span>
                    <span className="hidden md:inline">{ui.longTabs[tab.id]}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="flex flex-col gap-4 md:grid md:grid-cols-[220px_minmax(0,1fr)] md:gap-10 md:pt-2 lg:grid-cols-[280px_minmax(0,760px)] lg:gap-16">
          {/* Desktop table of contents */}
          <aside className="hidden md:block">
            <nav
              aria-label={ui.toc}
              className="sticky top-[97px] flex max-h-[calc(100dvh-121px)] flex-col gap-0.5 overflow-y-auto"
            >
              <p className="px-3 pb-2 text-[15px] leading-[22px] font-medium text-text-subtle">
                {ui.onThisPage}
              </p>
              {content.sections.map((section) => {
                const current = section.id === activeId;
                return (
                  <a
                    key={section.id}
                    href={`#${section.id}`}
                    aria-current={current ? "location" : undefined}
                    className={[
                      "rounded-[8px] px-3 py-[7px] text-[15px] leading-[22px] transition-colors",
                      current
                        ? "bg-primary-soft font-medium text-primary"
                        : "text-text-muted hover:bg-surface-muted hover:text-text",
                    ].join(" ")}
                  >
                    {section.heading}
                  </a>
                );
              })}
            </nav>
          </aside>

          {/* Main legal body */}
          <div className="flex min-w-0 flex-col gap-4 md:gap-7">
            {/* Quick summary */}
            <section className="flex flex-col gap-3.5 rounded-[16px] bg-primary-soft p-4 md:p-6">
              <h2 className="text-[17px] leading-[26px] font-semibold text-text">
                {content.summaryTitle}
              </h2>
              <ul className="flex flex-col gap-3.5">
                {content.summaryPoints.map((point) => {
                  const Icon = ICONS[point.icon];
                  return (
                    <li key={point.text} className="flex items-center gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface">
                        <Icon className="h-[18px] w-[18px] text-primary" aria-hidden="true" />
                      </span>
                      <span className="text-[15px] leading-[24px] text-text">{point.text}</span>
                    </li>
                  );
                })}
              </ul>
              <p className="text-[12px] leading-[18px] text-text-muted md:text-[15px] md:leading-[22px]">
                {content.summaryNote}
              </p>
            </section>

            {/* Full sections: an accordion on mobile, open sections divided by rules on desktop */}
            <div className="overflow-hidden rounded-[16px] border border-border bg-surface md:flex md:flex-col md:gap-7 md:overflow-visible md:rounded-none md:border-0 md:bg-transparent">
              {content.sections.map((section) => {
                const open = isDesktop || openIds.has(section.id);
                return (
                  <section
                    key={section.id}
                    id={section.id}
                    className="scroll-mt-[72px] border-t border-border first:border-t-0 md:scroll-mt-24 md:pt-7 md:first:pt-0"
                  >
                    <details
                      open={open}
                      onToggle={(e) => {
                        if (!isDesktop) setSectionOpen(section.id, e.currentTarget.open);
                      }}
                      // Before hydration, keep every section's text visible on desktop.
                      className="group md:[&::details-content]:[content-visibility:visible]"
                    >
                      <summary
                        tabIndex={isDesktop ? -1 : undefined}
                        onClick={isDesktop ? (e) => e.preventDefault() : undefined}
                        className="flex cursor-pointer list-none items-center gap-2 px-4 py-3.5 md:cursor-auto md:p-0 [&::-webkit-details-marker]:hidden"
                      >
                        <h2 className="flex-1 text-[15px] leading-[24px] font-medium text-text group-open:text-primary md:text-[17px] md:leading-[26px] md:font-semibold md:group-open:text-text">
                          {section.heading}
                        </h2>
                        <ChevronDown
                          className="h-5 w-5 shrink-0 text-text-muted transition-transform group-open:rotate-180 md:hidden"
                          aria-hidden="true"
                        />
                      </summary>
                      <div className="-mt-0.5 flex flex-col gap-3 px-4 pb-3.5 text-[15px] leading-[24px] text-text md:mt-3 md:px-0 md:pb-0">
                        {section.paragraphs.map((block, i) => (
                          <LegalBlockView key={i} block={block} />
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
                    </details>
                  </section>
                );
              })}
            </div>

            {/* Cross-link card */}
            <Link
              href={content.crossLink.href}
              className="flex items-center gap-3.5 rounded-[16px] border border-border bg-surface px-5 py-4 transition-colors hover:border-primary/40"
            >
              <CrossLinkIcon className="h-[22px] w-[22px] shrink-0 text-primary" aria-hidden="true" />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-[15px] leading-[24px] font-medium text-text">
                  {content.crossLink.title}
                </span>
                <span className="text-[13px] leading-[20px] text-text-muted md:text-[15px] md:leading-[22px]">
                  {content.crossLink.description}
                </span>
              </span>
              <ChevronRight className="h-5 w-5 shrink-0 text-text-subtle" aria-hidden="true" />
            </Link>

            {/* The site footer is desktop-only; mobile ends the document with this line. */}
            <p className="text-[12px] leading-[18px] text-text-subtle md:hidden">© 2569 ตลาดหอ</p>
          </div>
        </div>
      </div>
    </>
  );
}

function LegalBlockView({ block }: { block: LegalBlock }) {
  if (typeof block === "string") return <p>{block}</p>;
  return (
    <ul className="flex flex-col gap-2">
      {block.items.map((item) => (
        <li key={item} className="flex gap-2.5 pl-1">
          <span aria-hidden="true" className="text-primary">
            •
          </span>
          <span className="min-w-0">{item}</span>
        </li>
      ))}
    </ul>
  );
}
