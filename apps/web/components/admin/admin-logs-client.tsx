"use client";

import {
  ACCESS_LOG_EVENTS,
  ACCESS_LOG_PURPOSES,
  LIMITS,
  UuidSchema,
  type AccessLogPurpose,
  type AdminAccessLogEntry,
} from "@chula-marketplace/shared";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import Link from "next/link";
import { Fragment, useId, useMemo, useState, useTransition } from "react";
import { queryAdminAccessLogsAction } from "@/app/admin/actions";
import { AdminInfoNotice, AdminPageHeader } from "@/components/admin/admin-primitives";
import { Button } from "@/components/ui/button";
import { Select, type SelectOption } from "@/components/ui/select";
import { TextField } from "@/components/ui/text-field";
import {
  ACCESS_LOG_EVENT_LABELS,
  ACCESS_LOG_PURPOSE_LABELS,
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
  const actorInputId = useId();
  const targetInputId = useId();
  const fromInputId = useId();
  const toInputId = useId();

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

    startTransition(async () => {
      const res = await queryAdminAccessLogsAction({
        actorId: trimmedActor || undefined,
        targetId: resolvedTarget,
        eventType: eventType || undefined,
        from: range.from,
        to: range.to,
        purpose: purpose as AccessLogPurpose,
        limit: 200,
      });

      if (!res.ok) {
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
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <TextField
            id={actorInputId}
            label="ผู้กระทำ (รหัสผู้ใช้ UUID)"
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
            placeholder="ทั้งหมด หรือวางลิงก์ประกาศ"
            disabled={pending}
          />
          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] leading-[18px] font-medium text-text md:text-[15px] md:leading-[22px]">
              ช่วงเวลา (ไม่เกิน {LIMITS.accessLogMaxRangeDays} วัน)
            </span>
            <div className="grid grid-cols-2 gap-2">
              <input
                id={fromInputId}
                type="date"
                aria-label="ตั้งแต่วันที่"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                disabled={pending}
                className="h-12 w-full rounded-[12px] border border-border bg-surface px-2.5 text-[14px] text-text focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15"
              />
              <input
                id={toInputId}
                type="date"
                aria-label="ถึงวันที่"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                disabled={pending}
                className="h-12 w-full rounded-[12px] border border-border bg-surface px-2.5 text-[14px] text-text focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 items-end gap-3 md:grid-cols-[1fr_1fr_auto]">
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
            requiredMark
            placeholder="เลือกวัตถุประสงค์"
            value={purpose}
            onChange={setPurpose}
            options={purposeOptions}
            disabled={pending}
          />
          <Button type="submit" variant="primary" size="lg" loading={pending}>
            <Search className="h-4 w-4" aria-hidden="true" />
            <span>ค้นหา</span>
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
            <table className="w-full border-collapse text-left text-[14px]">
              <thead>
                <tr className="border-b border-border bg-bg text-[13px] font-semibold text-text-muted">
                  <th className="px-4 py-3 whitespace-nowrap">เวลา</th>
                  <th className="px-4 py-3">เหตุการณ์</th>
                  <th className="px-4 py-3 whitespace-nowrap">ผู้กระทำ</th>
                  <th className="px-4 py-3 whitespace-nowrap">เป้าหมาย</th>
                  <th className="px-4 py-3 whitespace-nowrap">IP</th>
                  <th className="px-4 py-3 whitespace-nowrap">อุปกรณ์</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {pageLogs.map((row) => {
                  const evLabel = ACCESS_LOG_EVENT_LABELS[row.eventType as keyof typeof ACCESS_LOG_EVENT_LABELS];
                  const device = row.userAgent ? parseSessionDevice(row.userAgent).label : "—";
                  const expanded = expandedId === row.id;
                  const hasExtraMetadata = Object.keys(row.metadata ?? {}).length > 0;

                  return (
                    <Fragment key={row.id}>
                      <tr
                        onClick={() =>
                          hasExtraMetadata && setExpandedId((prev) => (prev === row.id ? null : row.id))
                        }
                        className={[
                          "transition-colors",
                          hasExtraMetadata ? "cursor-pointer hover:bg-surface-muted/50" : "",
                        ].join(" ")}
                      >
                        <td className="px-4 py-3 whitespace-nowrap text-text-muted">
                          {formatThaiShortDateTime(row.createdAt)}
                        </td>
                        <td className="px-4 py-3">
                          <span className="font-medium text-text">
                            {evLabel ? `${evLabel} · ` : ""}
                          </span>
                          <span className="font-mono text-[12px] text-text-muted">
                            {row.eventType}
                          </span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {row.actorId ? (
                            <Link
                              href={`/admin/users?q=${encodeURIComponent(row.actorId)}&user=${encodeURIComponent(row.actorId)}`}
                              onClick={(e) => e.stopPropagation()}
                              className="text-primary hover:underline"
                              title={row.actorId}
                            >
                              {shortHexId(row.actorId)}
                            </Link>
                          ) : (
                            <span className="text-text-muted">{row.actorType}</span>
                          )}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-text-muted">
                          {row.targetId ? (
                            <span title={row.targetId}>{shortHexId(row.targetId)}</span>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap font-mono text-[13px] text-text-muted">
                          {row.ipAddress ?? "—"}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-text-muted">{device}</td>
                      </tr>
                      {expanded ? (
                        <tr className="bg-bg">
                          <td colSpan={6} className="px-4 py-2.5">
                            <pre className="overflow-x-auto font-mono text-[12px] leading-[18px] text-text-muted">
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
            <p className="text-[13px] text-text-muted">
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
                <span className="text-[13px] text-text-muted">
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
