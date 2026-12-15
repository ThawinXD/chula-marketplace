import { redirect } from "next/navigation";
import { Suspense } from "react";
import { requireAdmin } from "@/lib/auth";

export const instant = false;

async function AdminRedirectGate() {
  await requireAdmin("/admin");
  redirect("/admin/reports");
  return null;
}

export default function AdminIndexPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-bg" />}>
      <AdminRedirectGate />
    </Suspense>
  );
}
