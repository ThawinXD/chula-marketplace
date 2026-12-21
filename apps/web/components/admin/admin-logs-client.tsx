"use client";

import {
  ACCESS_LOG_EVENTS,
  ACCESS_LOG_PURPOSES,
  LIMITS,
  UuidSchema,
  type AccessLogPurpose,
  type AdminAccessLogEntry,
} from "@chula-marketplace/shared";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import { queryAdminAccessLogsAction } from "@/app/admin/actions";
import { handleAdminAuthFailure } from "@/components/admin/admin-auth-redirect";
import { AdminInfoNotice, AdminPageHeader } from "@/components/admin/admin-primitives";
import { runSafeAction } from "@/lib/safe-action";
import { Button } from "@/components/ui/button";
import { Select, type SelectOption } from "@/components/ui/select";
import { TextField } from "@/components/ui/text-field";
import {
  ACCESS_LOG_EVENT_LABELS,
  ACCESS_LOG_PURPOSE_LABELS,
  accessLogTargetLabel,
  adminErrorCopy,
  extractItemIdFromInput,
  shortHexId,
} from "@/lib/copy/admin";
import {
  formatThaiShortDateTime,
  ictDateRangeToIso,
  parseSessionDevice,
} from "@/lib/format";

const PAGE_SIZE = 25;

export function AdminLogsClient({
  initialActorId = "",
  initialTargetId = "",
  initialEventType = "",
  defaultFromDate,
  defaultToDate,
}: {
  initialActorId?: string;
  initialTargetId?: string;
  initialEventType?: string;
  defaultFromDate: string;
  defaultToDate: string;
}) {
  const router = useRouter();
  const actorInputId = useId();
  const targetInputId = useId();
  const fromInputId = useId();
  const toInputId = useId();
  const rangeLabelId = useId();

  const [actorId, setActorId] = useState(initialActorId);
  const [targetId, setTargetId] = useState(initialTargetId);
  const [fromDate, setFromDate] = useState(defaultFromDate);
  const [toDate, setToDate] = useState(defaultToDate);
  const [eventType, setEventType] = useState(initialEventType);
  const [purpose, setPurpose] = useState<string>("");

  const [logs, setLogs] = useState<AdminAccessLogEntry[] | null>(null);
  const [page, setPage] = useState(1);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const searchSeqRef = useRef(0);

  const routeKey = JSON.stringify([initialActorId, initialTargetId, initialEventType]);
  const [prevRouteKey, setPrevRouteKey] = useState(routeKey);
  if (routeKey !== prevRouteKey) {
    setPrevRouteKey(routeKey);
    setActorId(initialActorId);
    setTargetId(initialTargetId);
    setFromDate(defaultFromDate);
    setToDate(defaultToDate);
    setEventType(initialEventType);
    setLogs(null);
    setPage(1);
    setExpandedId(null);
    setErrorMessage(null);
  }

  useEffect(() => {
    searchSeqRef.current += 1;
  }, [routeKey]);

  const eventOptions: SelectOption[] = useMemo(
    () => [
      { value: "", label: "ทุกประเภท" },
      ...ACCESS_LOG_EVENTS.map((ev) => ({
        value: ev,
        label: `${ACCESS_LOG_EVENT_LABELS[ev]} · ${ev}`,
      })),
    ],
    [],
  );

  const purposeOptions: SelectOption[] = useMemo(
    () =>
      ACCESS_LOG_PURPOSES.map((p) => ({
        value: p,
        label: ACCESS_LOG_PURPOSE_LABELS[p],
      })),
    [],
  );

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    setErrorMessage(null);

    if (!purpose) {
      setErrorMessage(adminErrorCopy("VALIDATION_FAILED", "access_logs"));
      return;
    }

    const trimmedActor = actorId.trim();
    if (trimmedActor && !UuidSchema.safeParse(trimmedActor).success) {
      setErrorMessage("รหัสผู้กระทำต้องเป็น UUID ที่ถูกต้อง");
      return;
    }

    const trimmedTarget = targetId.trim();
    const resolvedTarget = trimmedTarget
      ? extractItemIdFromInput(trimmedTarget) ?? trimmedTarget
      : undefined;
    if (resolvedTarget && !UuidSchema.safeParse(resolvedTarget).success) {
      setErrorMessage("รหัสเป้าหมายต้องเป็น UUID หรือลิงก์ประกาศที่ถูกต้อง");
      return;
    }

    const range = ictDateRangeToIso(fromDate, toDate);
    if (!range) {
      setErrorMessage(adminErrorCopy("VALIDATION_FAILED", "access_logs"));
      return;
    }
    const diffMs = Date.parse(range.to) - Date.parse(range.from);
    if (diffMs < 0 || diffMs > LIMITS.accessLogMaxRangeDays * 86_400_000) {
      setErrorMessage(adminErrorCopy("VALIDATION_FAILED", "access_logs"));
      return;
    }

    const seq = ++searchSeqRef.current;
    startTransition(async () => {
      const res = await runSafeAction(() =>
        queryAdminAccessLogsAction({
          actorId: trimmedActor || undefined,
          targetId: resolvedTarget,
          eventType: eventType || undefined,
          from: range.from,
          to: range.to,
          purpose: purpose as AccessLogPurpose,
          limit: 200,
        }),
      );

      if (searchSeqRef.current !== seq) {
        return;
      }

      if (!res.ok) {
        if (handleAdminAuthFailure(router, res.code, "/admin/logs")) {
          return;
        }
        setErrorMessage(adminErrorCopy(res.code, "access_logs"));
        return;
      }

      setLogs(res.data.logs);
      setPage(1);
      setExpandedId(null);
    });
  }

  const totalPages = logs ? Math.max(1, Math.ceil(logs.length / PAGE_SIZE)) : 1;
  const pageLogs = logs ? logs.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) : [];

  return (
    <div className="flex flex-col gap-4">
      <AdminPageHeader
        title="บันทึกการใช้งาน"
        subtitle={`access log เก็บอย่างน้อย ${LIMITS.endedRetentionDays} วันตาม พ.ร.บ.คอมพิวเตอร์ฯ ทุกการค้นหาในหน้านี้ถูกบันทึกด้วย`}
      />

      <AdminInfoNotice tone="info">
        เลือกวัตถุประสงค์ทุกครั้งที่ค้นหา ค้นได้ครั้งละไม่เกิน {LIMITS.accessLogMaxRangeDays} วัน
        ส่งออกข้อมูลให้หน่วยงานทำตาม runbook ด้วยสิทธิ์ app_owner ไม่ใช่จากหน้านี้
      </AdminInfoNotice>

      <form
        onSubmit={handleSearch}
        className="flex flex-col gap-4 rounded-[16px] border border-border bg-surface p-5"
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <TextField
            id={actorInputId}
            label="ผู้กระทำ (รหัสผู้ใช้)"
            value={actorId}
            onChange={(e) => setActorId(e.target.value)}
            placeholder="ทั้งหมด"
            disabled={pending}
          />
          <TextField
            id={targetInputId}
            label="เป้าหมาย (รหัสประกาศหรือผู้ใช้)"
            value={targetId}
            onChange={(e) => setTargetId(e.target.value)}
            placeholder="ทั้งหมด"
            disabled={pending}
          />
          <div className="flex flex-col gap-1.5">
            <span
              id={rangeLabelId}
              className="text-[13px] leading-[18px] font-medium text-text md:text-[15px] md:leading-[22px]"
            >
              ช่วงเวลา
            </span>
            {/* One field-looking box around the two native date inputs. */}
            <div
              role="group"
              aria-labelledby={rangeLabelId}
              className={[
                "flex h-12 items-center gap-1 rounded-[12px] border border-border bg-surface px-2.5",
                "focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15",
                pending ? "bg-surface-muted opacity-65" : "",
              ].join(" ")}
            >
              <input
                id={fromInputId}
                type="date"
                aria-label="ตั้งแต่วันที่"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                disabled={pending}
                className="h-full min-w-0 flex-1 bg-transparent text-[15px] text-text focus:outline-none"
              />
              <span className="shrink-0 text-[15px] text-text-muted" aria-hidden="true">
                –
              </span>
              <input
                id={toInputId}
                type="date"
                aria-label="ถึงวันที่"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                disabled={pending}
                className="h-full min-w-0 flex-1 bg-transparent text-[15px] text-text focus:outline-none"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 items-end gap-4 md:grid-cols-[1fr_1fr_auto]">
          <Select
            label="ประเภทเหตุการณ์"
            placeholder="ทุกประเภท"
            value={eventType}
            onChange={setEventType}
            options={eventOptions}
            disabled={pending}
          />
          <Select
            label="วัตถุประสงค์ (บังคับ)"
            placeholder="เลือกวัตถุประสงค์"
            value={purpose}
            onChange={setPurpose}
            options={purposeOptions}
            disabled={pending}
          />
          <Button type="submit" variant="primary" loading={pending}>
            ค้นหา
          </Button>
        </div>

        {errorMessage ? <AdminInfoNotice tone="warning">{errorMessage}</AdminInfoNotice> : null}
      </form>

      {logs === null ? (
        <div className="flex min-h-[220px] items-center justify-center rounded-[16px] border border-border bg-surface p-8 text-center text-[15px] text-text-muted">
          เลือกวัตถุประสงค์และกด “ค้นหา” เพื่อดูบันทึกการใช้งาน
        </div>
      ) : logs.length === 0 ? (
        <div className="flex min-h-[220px] items-center justify-center rounded-[16px] border border-border bg-surface p-8 text-center text-[15px] text-text-muted">
          ไม่พบบันทึกการใช้งานตามเงื่อนไขในช่วงเวลานี้
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="overflow-x-auto rounded-[16px] border border-border bg-surface">
            <table className="w-full border-collapse text-left text-[15px] leading-[24px]">
              <thead>
                <tr className="border-b border-border bg-bg font-medium text-text">
                  <th className="px-5 py-3 font-medium whitespace-nowrap">เวลา</th>
                  <th className="px-3 py-3 font-medium">เหตุการณ์</th>
                  <th className="px-3 py-3 font-medium whitespace-nowrap">ผู้กระทำ</th>
                  <th className="px-3 py-3 font-medium whitespace-nowrap">เป้าหมาย</th>
                  <th className="px-3 py-3 font-medium whitespace-nowrap">IP</th>
                  <th className="px-5 py-3 font-medium whitespace-nowrap">อุปกรณ์</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {pageLogs.map((row) => {
                  const evLabel = ACCESS_LOG_EVENT_LABELS[row.eventType as keyof typeof ACCESS_LOG_EVENT_LABELS];
                  const device = row.userAgent ? parseSessionDevice(row.userAgent).label : "—";
                  const expanded = expandedId === row.id;
                  const hasExtraMetadata = Object.keys(row.metadata ?? {}).length > 0;
                  const detailRowId = `access-log-detail-${row.id}`;
                  const eventText = `${evLabel ? `${evLabel} · ` : ""}${row.eventType}`;

                  return (
                    <Fragment key={row.id}>
                      <tr className={hasExtraMetadata ? "transition-colors hover:bg-surface-muted/50" : "transition-colors"}>
                        <td className="px-5 py-[11px] whitespace-nowrap text-text">
                          {formatThaiShortDateTime(row.createdAt)}
                        </td>
                        <td className="px-3 py-[11px] wrap-anywhere text-text">
                          {hasExtraMetadata ? (
                            <button
                              type="button"
                              aria-expanded={expanded}
                              aria-controls={detailRowId}
                              onClick={() =>
                                setExpandedId((prev) => (prev === row.id ? null : row.id))
                              }
                              className="inline-flex items-center gap-1.5 rounded-[6px] text-left wrap-anywhere text-text hover:text-primary cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                            >
                              <ChevronRight
                                className={[
                                  "h-4 w-4 shrink-0 text-text-muted transition-transform",
                                  expanded ? "rotate-90" : "",
                                ].join(" ")}
                                aria-hidden="true"
                              />
                              <span>{eventText}</span>
                            </button>
                          ) : (
                            eventText
                          )}
                        </td>
                        <td className="px-3 py-[11px] whitespace-nowrap">
                          {row.actorId ? (
                            <Link
                              href={`/admin/users?q=${encodeURIComponent(row.actorId)}&user=${encodeURIComponent(row.actorId)}`}
                              className="rounded-[4px] text-text underline-offset-2 hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                              title={row.actorId}
                            >
                              {shortHexId(row.actorId)}
                            </Link>
                          ) : (
                            <span className="text-text-muted">{row.actorType}</span>
                          )}
                        </td>
                        <td className="px-3 py-[11px] whitespace-nowrap">
                          {row.targetId ? (
                            <span className="text-text" title={row.targetId}>
                              {accessLogTargetLabel(row.eventType, row.targetId)}
                            </span>
                          ) : (
                            <span className="text-text-muted">—</span>
                          )}
                        </td>
                        <td className="px-3 py-[11px] whitespace-nowrap text-text">
                          {row.ipAddress ?? <span className="text-text-muted">—</span>}
                        </td>
                        <td className="px-5 py-[11px] whitespace-nowrap text-text">{device}</td>
                      </tr>
                      {expanded ? (
                        <tr id={detailRowId} className="bg-bg">
                          <td colSpan={6} className="px-5 py-2.5">
                            <pre className="overflow-x-auto font-mono text-[15px] leading-[22px] text-text-muted">
                              {JSON.stringify(row.metadata, null, 2)}
                            </pre>
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[15px] leading-[24px] text-text-muted">
              แสดง {logs.length} รายการ · การค้นหานี้ถูกบันทึกเป็น ADMIN_LOG_ACCESSED
              พร้อมวัตถุประสงค์และช่วงเวลาที่ค้น
            </p>
            {totalPages > 1 ? (
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  <span>ก่อนหน้า</span>
                </Button>
                <span className="text-[15px] text-text-muted">
                  หน้า {page} / {totalPages}
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  <span>ถัดไป</span>
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
