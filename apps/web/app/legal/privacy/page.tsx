import type { Metadata } from "next";
import { MarketplaceShell } from "@/components/layout/marketplace-shell";
import { LegalDocument } from "@/components/legal/legal-document";
import { PRIVACY_CONTENT } from "@/content/legal/privacy";

export const metadata: Metadata = {
  title: "ประกาศความเป็นส่วนตัว",
};

export default function PrivacyPage() {
  return (
    <MarketplaceShell hideMobileHeader showBottomNav={false}>
      <LegalDocument activeTab="privacy" contentByLang={PRIVACY_CONTENT} />
    </MarketplaceShell>
  );
}
