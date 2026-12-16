import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { StatusProvider } from "@/components/layout/status-provider";
import { ToastProvider } from "@/components/ui/toast";
import { getServerEnv } from "@/lib/env";
import "./globals.css";

const ibmPlexSansThai = localFont({
  src: [
    { path: "../assets/fonts/IBMPlexSansThai-Regular.ttf", weight: "400", style: "normal" },
    { path: "../assets/fonts/IBMPlexSansThai-Medium.ttf", weight: "500", style: "normal" },
    { path: "../assets/fonts/IBMPlexSansThai-SemiBold.ttf", weight: "600", style: "normal" },
    { path: "../assets/fonts/IBMPlexSansThai-Bold.ttf", weight: "700", style: "normal" },
  ],
  variable: "--font-ibm-plex-sans-thai",
  display: "swap",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export function generateMetadata(): Metadata {
  const env = getServerEnv();
  const baseUrl = new URL(env.NEXT_PUBLIC_WEB_BASE_URL);
  return {
    metadataBase: baseUrl,
    title: {
      default: "ตลาดหอ — ตลาดซื้อขายของมือสองนิสิตหอพักจุฬาฯ",
      template: "%s · ตลาดหอ",
    },
    description:
      "ตลาดซื้อขายของมือสองสำหรับนิสิตที่พักในหอพักจุฬาลงกรณ์มหาวิทยาลัย ง่าย ปลอดภัย ไม่มีค่าธรรมเนียม",
    openGraph: {
      siteName: "ตลาดหอ",
      locale: "th_TH",
      type: "website",
      images: [{ url: "/og-default.png", width: 1200, height: 630, alt: "ตลาดหอ" }],
    },
    twitter: {
      card: "summary_large_image",
    },
  };
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  const maintenanceBanner = getServerEnv().MAINTENANCE_BANNER;

  return (
    <html lang="th" className={`${ibmPlexSansThai.variable} h-full antialiased`}>
      <body className="min-h-full bg-bg text-text font-sans">
        <StatusProvider maintenanceBanner={maintenanceBanner}>
          <ToastProvider>{children}</ToastProvider>
        </StatusProvider>
      </body>
    </html>
  );
}
