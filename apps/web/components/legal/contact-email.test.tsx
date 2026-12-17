import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({ PUBLIC_ENV: { contactEmail: "team@example.test" as string | null } }));
vi.mock("@/lib/public-env", () => env);
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode; [key: string]: unknown }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/components/layout/app-bar", () => ({ AppBar: () => null }));
vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

import { SiteFooter } from "@/components/layout/site-footer";
import { LegalDocument } from "@/components/legal/legal-document";
import { PRIVACY_CONTENT } from "@/content/legal/privacy";
import { TERMS_CONTENT } from "@/content/legal/terms";

afterEach(() => {
  cleanup();
  env.PUBLIC_ENV.contactEmail = "team@example.test";
});

const mailtoLinks = () =>
  screen.getAllByRole("link").filter((a) => a.getAttribute("href") === "mailto:team@example.test");

describe("contact email", () => {
  it("shows the address as a mailto link in the privacy notice's contact section, in Thai and English", () => {
    render(<LegalDocument activeTab="privacy" contentByLang={PRIVACY_CONTENT} />);
    const th = mailtoLinks();
    expect(th).toHaveLength(1);
    expect(th[0]!.closest("section")?.id).toBe("contact");
    expect(th[0]!.textContent).toBe("team@example.test");

    fireEvent.click(screen.getByRole("button", { name: "English" }));
    expect(mailtoLinks()).toHaveLength(1);
  });

  it("shows it in the Terms' takedown and contact sections", () => {
    render(<LegalDocument activeTab="terms" contentByLang={TERMS_CONTENT} />);
    expect(mailtoLinks().map((a) => a.closest("section")?.id)).toEqual(["takedown", "law"]);
  });

  it("adds a ติดต่อเรา link to the footer", () => {
    render(<SiteFooter />);
    expect(screen.getByRole("link", { name: "ติดต่อเรา" }).getAttribute("href")).toBe("mailto:team@example.test");
  });

  it("shows no address and no footer link when none is configured", () => {
    env.PUBLIC_ENV.contactEmail = null;
    render(
      <>
        <LegalDocument activeTab="terms" contentByLang={TERMS_CONTENT} />
        <SiteFooter />
      </>,
    );
    expect(screen.queryAllByRole("link").some((a) => a.getAttribute("href")?.startsWith("mailto:"))).toBe(false);
  });
});
