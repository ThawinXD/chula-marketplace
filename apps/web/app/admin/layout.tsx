import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { AdminShell } from "@/components/admin/admin-shell";
import { fetchAdminReports, fetchAdminTakedowns } from "@/lib/api-client";
import { requireAdmin } from "@/lib/auth";
import { shortHexId } from "@/lib/copy/admin";

export const instant = false;

export const metadata: Metadata = {
  title: "ผู้ดูแลระบบ",
  robots: { index: false, follow: false },
};

async function AdminLayoutGate({ children }: { children: ReactNode }) {
  const { token, client, me } = await requireAdmin("/admin");

  const [reportsRes, takedownsRes] = await Promise.all([
    fetchAdminReports(token, "OPEN", client).catch(() => null),
    fetchAdminTakedowns(token, "PENDING", client).catch(() => null),
  ]);

  const openReportsCount = reportsRes?.open?.length ?? 0;
  const pendingTakedownsCount = takedownsRes?.takedowns?.length ?? 0;

  return (
    <AdminShell
      openReportsCount={openReportsCount}
      pendingTakedownsCount={pendingTakedownsCount}
      adminShortId={shortHexId(me.id)}
    >
      {children}
    </AdminShell>
  );
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-bg" />}>
      <AdminLayoutGate>{children}</AdminLayoutGate>
    </Suspense>
  );
}
