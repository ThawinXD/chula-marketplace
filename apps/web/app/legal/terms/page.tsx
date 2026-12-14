import type { Metadata } from "next";
import { MarketplaceShell } from "@/components/layout/marketplace-shell";
import { LegalDocument } from "@/components/legal/legal-document";
import { TERMS_CONTENT } from "@/content/legal/terms";

export const metadata: Metadata = {
  title: "ข้อกำหนดการใช้งาน",
};

export default function TermsPage() {
  return (
    <MarketplaceShell hideMobileHeader showBottomNav={false}>
      <LegalDocument activeTab="terms" contentByLang={TERMS_CONTENT} />
    </MarketplaceShell>
  );
}
