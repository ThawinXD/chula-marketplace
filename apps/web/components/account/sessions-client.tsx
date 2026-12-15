"use client";

import type { SessionInfo } from "@chula-marketplace/shared";
import { AlertTriangle, Laptop, Smartphone } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  revokeOtherSessionsAction,
  revokeSessionAction,
} from "@/app/me/sessions/actions";
import { useSiteStatus } from "@/components/layout/status-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { accountErrorCopy } from "@/lib/copy/errors";
import {
  formatRelativeThaiTime,
  formatThaiDate,
  parseSessionDevice,
} from "@/lib/format";

export function SessionsClient({
  initialSessions,
  nowIso,
}: {
  initialSessions: SessionInfo[];
  nowIso: string;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const { isOffline } = useSiteStatus();
  const nowDate = new Date(nowIso);

  const [sessions, setSessions] = useState<SessionInfo[]>(initialSessions);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmAllOpen, setConfirmAllOpen] = useState(false);
  const [revokingAll, setRevokingAll] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const otherCount = sessions.filter((s) => !s.isCurrent).length;

  async function handleRevokeOne(session: SessionInfo) {
    if (busyId || revokingAll) return;
    if (isOffline) {
      setErrorMessage(accountErrorCopy("OFFLINE"));
      return;
    }

    const device = parseSessionDevice(session.userAgent);
    setBusyId(session.id);
    setErrorMessage(null);
    const res = await revokeSessionAction(session.id);
    setBusyId(null);

    if (res.ok) {
      setSessions((prev) => prev.filter((item) => item.id !== session.id));
      showToast(`ออกจากระบบ ${device.label} แล้ว`);
      router.refresh();
      return;
    }

    if (res.code === "UNAUTHENTICATED") {
      router.push("/login?next=/me/sessions");
      return;
    }
    setErrorMessage(accountErrorCopy(res.code));
  }

  async function handleRevokeAllOthers() {
    if (revokingAll) return;
    if (isOffline) {
      setConfirmAllOpen(false);
      setErrorMessage(accountErrorCopy("OFFLINE"));
      return;
    }

    setRevokingAll(true);
    setErrorMessage(null);
    const res = await revokeOtherSessionsAction();
    setRevokingAll(false);
    setConfirmAllOpen(false);

    if (res.ok) {
      setSessions((prev) => prev.filter((item) => item.isCurrent));
      showToast("ออกจากระบบอุปกรณ์อื่นทั้งหมดแล้ว");
      router.refresh();
      return;
    }

    if (res.code === "UNAUTHENTICATED") {
      router.push("/login?next=/me/sessions");
      return;
    }
    setErrorMessage(accountErrorCopy(res.code));
  }

  return (
    <div className="flex w-full max-w-[680px] flex-col gap-4">
      <div>
        <h1 className="hidden text-[26px] leading-[36px] font-bold text-text md:block">
          อุปกรณ์ที่เข้าสู่ระบบ
        </h1>
        <p className="text-[14px] leading-[22px] text-text-muted md:mt-1 md:text-[15px]">
          หากพบอุปกรณ์ที่ไม่รู้จัก ให้ออกจากระบบอุปกรณ์นั้นทันที
        </p>
      </div>

      {errorMessage ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[14px] bg-danger-soft px-4 py-3 text-[14px] leading-[20px] text-danger"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>{errorMessage}</p>
        </div>
      ) : null}

      <div className="flex flex-col gap-3">
        {sessions.map((session) => {
          const device = parseSessionDevice(session.userAgent);
          const DeviceIcon = device.kind === "mobile" ? Smartphone : Laptop;
          const busy = busyId === session.id;
          const lastActiveLabel = session.isCurrent
            ? "ตอนนี้"
            : formatRelativeThaiTime(session.lastActiveAt, nowDate);

          return (
            <article
              key={session.id}
              className="flex flex-col gap-3.5 rounded-[16px] border border-border bg-surface p-4"
            >
              <div className="flex items-start gap-3.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-surface-muted text-text-muted">
                  <DeviceIcon className="h-5 w-5" aria-hidden="true" />
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-[15px] leading-[22px] font-semibold text-text">
                      {device.label}
                    </p>
                    {session.isCurrent ? <Badge tone="green">อุปกรณ์นี้</Badge> : null}
                  </div>

                  <p className="mt-1 text-[13px] leading-[20px] text-text-muted md:text-[14px]">
                    IP {session.lastIp}
                  </p>
                  <p className="text-[13px] leading-[20px] text-text-muted md:text-[14px]">
                    ใช้งานล่าสุด: {lastActiveLabel}
                    {!session.isCurrent ? ` · เข้าสู่ระบบ ${formatThaiDate(session.createdAt)}` : ""}
                  </p>
                </div>
              </div>

              {!session.isCurrent ? (
                <Button
                  variant="danger"
                  size="sm"
                  fullWidth
                  loading={busy}
                  disabled={revokingAll || isOffline || (busyId !== null && !busy)}
                  onClick={() => void handleRevokeOne(session)}
                >
                  ออกจากระบบอุปกรณ์นี้
                </Button>
              ) : null}
            </article>
          );
        })}
      </div>

      {otherCount > 0 ? (
        <div className="pt-1">
          <Button
            variant="secondary"
            size="lg"
            fullWidth
            disabled={revokingAll || busyId !== null || isOffline}
            onClick={() => setConfirmAllOpen(true)}
            className="md:w-auto"
          >
            ออกจากระบบอุปกรณ์อื่นทั้งหมด
          </Button>
        </div>
      ) : null}

      <ConfirmDialog
        open={confirmAllOpen}
        onClose={() => setConfirmAllOpen(false)}
        onConfirm={() => void handleRevokeAllOthers()}
        title={`ออกจากระบบอุปกรณ์อื่น ${otherCount} เครื่อง?`}
        description="อุปกรณ์นี้ยังเข้าสู่ระบบอยู่"
        confirmLabel="ออกจากระบบอุปกรณ์อื่น"
        loading={revokingAll}
      />
    </div>
  );
}
