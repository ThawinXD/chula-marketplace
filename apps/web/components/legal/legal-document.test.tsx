import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({
  pathname: "/legal/terms",
  pending: null as Promise<never> | null,
}));
vi.mock("@/lib/public-env", () => ({ PUBLIC_ENV: { contactEmail: null } }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode; [key: string]: unknown }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => {
    if (nav.pending) throw nav.pending;
    return nav.pathname;
  },
}));
vi.mock("@/components/layout/app-bar", () => ({ AppBar: () => null }));

import { SiteFooter } from "@/components/layout/site-footer";
import { LegalDocument } from "@/components/legal/legal-document";
import { PRIVACY_CONTENT } from "@/content/legal/privacy";
import { TERMS_CONTENT } from "@/content/legal/terms";

function setViewport(desktop: boolean) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: desktop && query.includes("min-width"),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
  });
}

async function flushFrames() {
  await act(async () => {
    await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
  });
}

const details = (id: string) => document.getElementById(id)!.querySelector("details")!;

beforeEach(() => {
  setViewport(false);
  window.location.hash = "";
});

afterEach(() => {
  cleanup();
  nav.pathname = "/legal/terms";
  nav.pending = null;
});

describe("legal document on mobile", () => {
  it("shows the sections as an accordion with only the first open", () => {
    render(<LegalDocument activeTab="terms" contentByLang={TERMS_CONTENT} />);
    expect(details("scope").open).toBe(true);
    expect(details("eligibility").open).toBe(false);
    // Closed sections keep their text in the page, so find-in-page still reaches it.
    expect(document.getElementById("eligibility")!.textContent).toContain(
      TERMS_CONTENT.th.sections[1]!.paragraphs[0] as string,
    );
  });

  it("opens a section when its heading is toggled", () => {
    render(<LegalDocument activeTab="terms" contentByLang={TERMS_CONTENT} />);
    const el = details("role");
    el.open = true;
    fireEvent(el, new Event("toggle"));
    expect(details("role").open).toBe(true);
  });

  it("opens the section named in the URL hash", async () => {
    window.location.hash = "#takedown";
    render(<LegalDocument activeTab="terms" contentByLang={TERMS_CONTENT} />);
    await flushFrames();
    expect(details("takedown").open).toBe(true);
  });

  it("ignores malformed percent-encoded URL hashes without throwing URIError", async () => {
    window.location.hash = "#%E0%A4%A";
    expect(() => render(<LegalDocument activeTab="terms" contentByLang={TERMS_CONTENT} />)).not.toThrow();
    await flushFrames();
    window.location.hash = "#%";
    expect(() => fireEvent(window, new Event("hashchange"))).not.toThrow();
  });

  it("marks the current document in the switcher", () => {
    render(<LegalDocument activeTab="privacy" contentByLang={PRIVACY_CONTENT} />);
    const switcher = screen.getByRole("navigation", { name: "เอกสาร" });
    const current = within(switcher)
      .getAllByRole("link")
      .filter((a) => a.getAttribute("aria-current") === "page");
    expect(current.map((a) => a.getAttribute("href"))).toEqual(["/legal/privacy"]);
  });

  it("shows each summary point with an icon", () => {
    render(<LegalDocument activeTab="privacy" contentByLang={PRIVACY_CONTENT} />);
    const summary = screen.getByRole("heading", { name: "สรุปสั้น ๆ" }).closest("section")!;
    const points = within(summary).getAllByRole("listitem");
    expect(points).toHaveLength(PRIVACY_CONTENT.th.summaryPoints.length);
    for (const point of points) expect(point.querySelector("svg")).not.toBeNull();
  });
});

describe("legal document on desktop", () => {
  beforeEach(() => setViewport(true));

  it("shows every section open, with a table of contents headed ในหน้านี้", () => {
    render(<LegalDocument activeTab="terms" contentByLang={TERMS_CONTENT} />);
    for (const section of TERMS_CONTENT.th.sections) expect(details(section.id).open).toBe(true);
    const toc = screen.getByRole("navigation", { name: "สารบัญ" });
    expect(within(toc).getByText("ในหน้านี้")).toBeTruthy();
    expect(within(toc).getAllByRole("link")).toHaveLength(TERMS_CONTENT.th.sections.length);
  });

  it("shows the breadcrumb and the long version line", () => {
    render(<LegalDocument activeTab="terms" contentByLang={TERMS_CONTENT} />);
    const crumbs = screen.getByRole("navigation", { name: "ตำแหน่งหน้า" });
    expect(within(crumbs).getByRole("link", { name: "หน้าแรก" }).getAttribute("href")).toBe("/");
    expect(screen.getByText("ฉบับที่ 1 · มีผลตั้งแต่วันที่ 28 ธันวาคม 2569")).toBeTruthy();
  });

  it("switches the document language", () => {
    render(<LegalDocument activeTab="privacy" contentByLang={PRIVACY_CONTENT} />);
    fireEvent.click(screen.getByRole("button", { name: "English" }));
    expect(screen.getByRole("navigation", { name: "Contents" })).toBeTruthy();
    expect(screen.getByText("On this page")).toBeTruthy();
  });
});

describe("legal content", () => {
  it("renders every item of a bulleted block as a list item", () => {
    render(<LegalDocument activeTab="terms" contentByLang={TERMS_CONTENT} />);
    const prohibited = document.getElementById("prohibited")!;
    const block = TERMS_CONTENT.th.sections.find((s) => s.id === "prohibited")!.paragraphs[1];
    expect(typeof block).toBe("object");
    expect(within(prohibited).getAllByRole("listitem").map((li) => li.textContent)).toEqual(
      (block as { items: string[] }).items.map((item) => `•${item}`),
    );
  });

  it("keeps the same sections in both languages", () => {
    for (const content of [TERMS_CONTENT, PRIVACY_CONTENT]) {
      expect(content.en.sections.map((s) => s.id)).toEqual(content.th.sections.map((s) => s.id));
    }
  });
});

describe("site footer", () => {
  it("highlights the link to the current legal page only", () => {
    nav.pathname = "/legal/privacy";
    render(<SiteFooter />);
    const current = screen
      .getAllByRole("link")
      .filter((a) => a.getAttribute("aria-current") === "page")
      .map((a) => a.textContent);
    expect(current).toEqual(["ประกาศความเป็นส่วนตัว"]);
  });

  it("renders the footer links as a Suspense fallback while pathname is pending", () => {
    nav.pending = new Promise(() => {});
    render(<SiteFooter />);
    const links = screen.getAllByRole("link");
    expect(links.map((a) => a.getAttribute("href"))).toEqual([
      "/guide",
      "/legal/terms",
      "/legal/privacy",
      "/legal/terms#takedown",
    ]);
    expect(links.some((a) => a.hasAttribute("aria-current"))).toBe(false);
  });
});
