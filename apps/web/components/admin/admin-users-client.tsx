"use client";

import type {
  AdminBanRequest,
  AdminUser,
  AdminUserDetail,
  ProfileResetReason,
  UserStatus,
} from "@chula-marketplace/shared";
import { BadgeCheck, Check, Copy, FileSearch, Search, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import {
  banAdminUserAction,
  fetchAdminUserDetailAction,
  queryAdminUsersAction,
  resetAdminUserProfileAction,
} from "@/app/admin/actions";
import {
  AdminAuditFooterNote,
  AdminItemStatusBadge,
  AdminUserStatusBadge,
} from "@/components/admin/admin-badges";
import { AdminBanUserDialog, AdminResetProfileDialog } from "@/components/admin/admin-dialogs";
import {
  AdminDetailEmpty,
  AdminInfoNotice,
  AdminPageHeader,
  AdminSplitLayout,
} from "@/components/admin/admin-primitives";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClasses } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { useToast } from "@/components/ui/toast";
import {
  ADMIN_REMOVAL_REASON_LABELS,
  ADMIN_REPORT_REASON_LABELS,
  adminErrorCopy,
  shortHexId,
} from "@/lib/copy/admin";
import {
  accountAgeDaysFromIso,
  formatAccountAgeDaysThai,
  formatPriceThb,
  formatThaiDate,
  formatThaiShortDate,
} from "@/lib/format";

export function AdminUsersClient({
  currentAdminId,
  initialUsers,
  initialDetail,
  initialQuery,
  nowIso,
}: {
  currentAdminId?: string;
  initialUsers: AdminUser[];
  initialDetail: AdminUserDetail | null;
  initialQuery: { q: string; status?: UserStatus };
  nowIso: string;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const nowDate = useMemo(() => new Date(nowIso), [nowIso]);

  const [users, setUsers] = useState<AdminUser[]>(initialUsers);
  const [searchInput, setSearchInput] = useState(initialQuery.q);
  const [statusFilter, setStatusFilter] = useState<UserStatus | undefined>(initialQuery.status);
  const [selectedId, setSelectedId] = useState<string | null>(
    initialDetail?.user.id ?? initialUsers[0]?.id ?? null,
  );
  const [detailCache, setDetailCache] = useState<Record<string, AdminUserDetail | "missing">>(
    () => (initialDetail ? { [initialDetail.user.id]: initialDetail } : {}),
  );

  const [searching, startSearchTransition] = useTransition();
  const [mutating, startMutateTransition] = useTransition();
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [banOpen, setBanOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);

  const selectedSummary = useMemo(
    () => users.find((u) => u.id === selectedId) ?? users[0] ?? null,
    [users, selectedId],
  );

  const activeDetail = useMemo(() => {
    if (!selectedSummary) return null;
    const cached = detailCache[selectedSummary.id];
    return cached && cached !== "missing" ? cached : null;
  }, [detailCache, selectedSummary]);

  async function loadDetail(userId: string, force = false) {
    if (!force && detailCache[userId] !== undefined) return;
    setLoadingDetail(true);
    const res = await fetchAdminUserDetailAction(userId);
    setLoadingDetail(false);
    setDetailCache((prev) => ({
      ...prev,
      [userId]: res.ok ? res.data : "missing",
    }));
  }

  function runQuery(next: { q: string; status?: UserStatus }, preferId?: string) {
    setBannerError(null);
    const trimmed = next.q.trim();
    startSearchTransition(async () => {
      const res = await queryAdminUsersAction({
        q: trimmed || undefined,
        status: next.status,
      });
      if (!res.ok) {
        setBannerError(adminErrorCopy(res.code, "user"));
        return;
      }
      setUsers(res.data.users);
      const nextSelected =
        (preferId && res.data.users.some((u) => u.id === preferId)
          ? preferId
          : res.data.users[0]?.id) ?? null;
      setSelectedId(nextSelected);
      if (nextSelected) {
        void loadDetail(nextSelected, true);
      }
    });
  }

  function selectStatusChip(status?: UserStatus) {
    setStatusFilter(status);
    runQuery({ q: searchInput, status });
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    runQuery({ q: searchInput, status: statusFilter });
  }

  function handleSelectRow(user: AdminUser) {
    setSelectedId(user.id);
    setBannerError(null);
    void loadDetail(user.id);
  }

  function refreshCurrent(userId: string) {
    setDetailCache((prev) => {
      const next = { ...prev };
      delete next[userId];
      return next;
    });
    runQuery({ q: searchInput, status: statusFilter }, userId);
    router.refresh();
  }

  function handleBanSubmit(body: AdminBanRequest) {
    if (!selectedSummary || selectedSummary.role === "ADMIN" || selectedSummary.id === currentAdminId) {
      return;
    }
    const userId = selectedSummary.id;
    setDialogError(null);
    setBannerError(null);
    startMutateTransition(async () => {
      const res = await banAdminUserAction(userId, body);
      if (res.ok) {
        setBanOpen(false);
        showToast(`แบนผู้ใช้แล้ว ลบประกาศ ${res.data.removedItemIds.length} รายการ`);
        refreshCurrent(userId);
        return;
      }
      if (res.code === "INVALID_STATE" || res.code === "NOT_FOUND") {
        setBanOpen(false);
        setBannerError(adminErrorCopy(res.code, "user"));
        refreshCurrent(userId);
        return;
      }
      setDialogError(adminErrorCopy(res.code, "user"));
    });
  }

  function handleResetSubmit(reason: ProfileResetReason) {
    if (!selectedSummary) return;
    const userId = selectedSummary.id;
    setDialogError(null);
    setBannerError(null);
    startMutateTransition(async () => {
      const res = await resetAdminUserProfileAction(userId, reason);
      if (res.ok) {
        setResetOpen(false);
        showToast("รีเซ็ตโปรไฟล์แล้ว");
        refreshCurrent(userId);
        return;
      }
      if (res.code === "INVALID_STATE" || res.code === "NOT_FOUND") {
        setResetOpen(false);
        setBannerError(adminErrorCopy(res.code, "user"));
        refreshCurrent(userId);
        return;
      }
      setDialogError(adminErrorCopy(res.code, "user"));
    });
  }

  async function handleCopyUuid(id: string) {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      // Ignore clipboard failures
    }
  }

  const displayUser = activeDetail?.user ?? selectedSummary;
  const userListings = activeDetail?.listings ?? [];
  const isDisplayAdmin = displayUser
    ? displayUser.role === "ADMIN" || displayUser.id === currentAdminId
    : false;

  return (
    <div>
      <AdminPageHeader
        title="ผู้ใช้"
        subtitle="ค้นหาด้วยชื่อหรือรหัสผู้ใช้ หน้านี้ไม่แสดงอีเมลและชื่อเต็ม"
        actions={
          <>
            <Chip selected={statusFilter === undefined} onClick={() => selectStatusChip(undefined)}>
              ทั้งหมด
            </Chip>
            <Chip selected={statusFilter === "ACTIVE"} onClick={() => selectStatusChip("ACTIVE")}>
              ใช้งาน
            </Chip>
            <Chip selected={statusFilter === "BANNED"} onClick={() => selectStatusChip("BANNED")}>
              ถูกแบน
            </Chip>
            <Chip selected={statusFilter === "DELETED"} onClick={() => selectStatusChip("DELETED")}>
              ลบบัญชีแล้ว
            </Chip>
          </>
        }
      />

      {bannerError ? (
        <div className="mb-4">
          <AdminInfoNotice tone="warning">{bannerError}</AdminInfoNotice>
        </div>
      ) : null}

      <AdminSplitLayout
        listHeader={
          <form onSubmit={handleSearchSubmit} className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-text-subtle"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="ค้นหาชื่อหรือรหัสผู้ใช้"
              aria-label="ค้นหาชื่อหรือรหัสผู้ใช้"
              className="h-11 w-full rounded-[12px] border border-border bg-surface pr-9 pl-10 text-[15px] text-text placeholder:text-text-subtle focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15"
            />
            {searchInput ? (
              <button
                type="button"
                aria-label="ล้างคำค้นหา"
                onClick={() => {
                  setSearchInput("");
                  runQuery({ q: "", status: statusFilter });
                }}
                className="absolute top-1/2 right-2.5 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-text-muted hover:bg-surface-muted cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </form>
        }
        list={
          searching ? (
            <div className="rounded-[16px] border border-border bg-surface p-6 text-center text-[14px] text-text-muted">
              กำลังค้นหาผู้ใช้…
            </div>
          ) : users.length === 0 ? (
            <div className="rounded-[16px] border border-border bg-surface p-6 text-center text-[14px] text-text-muted">
              ไม่พบผู้ใช้ตามเงื่อนไขที่ค้นหา
            </div>
          ) : (
            <div className="overflow-hidden rounded-[16px] border border-border bg-surface divide-y divide-border">
              {users.map((user) => {
                const selected = selectedSummary?.id === user.id;
                const displayName = user.name ?? `ผู้ใช้ ${shortHexId(user.id)}`;
                const ageDays = accountAgeDaysFromIso(user.createdAt, nowDate);

                return (
                  <button
                    key={user.id}
                    type="button"
                    onClick={() => handleSelectRow(user)}
                    className={[
                      "flex w-full items-center gap-3 p-3.5 text-left transition-colors cursor-pointer",
                      selected ? "bg-primary-soft/70" : "hover:bg-surface-muted/60",
                    ].join(" ")}
                  >
                    <Avatar src={user.avatarUrl} name={displayName} size={48} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[15px] leading-[22px] font-medium text-text">
                        {displayName}
                      </p>
                      <p className="mt-0.5 truncate text-[13px] leading-[18px] text-text-muted">
                        {user.status === "DELETED"
                          ? `${shortHexId(user.id)} · ลบบัญชีแล้ว`
                          : user.status === "BANNED"
                            ? `${shortHexId(user.id)} · ถูกแบน`
                            : `${shortHexId(user.id)} · ${
                                user.isChulaVerified
                                  ? "นิสิตจุฬาฯ"
                                  : formatAccountAgeDaysThai(ageDays)
                              } · ประกาศ ${user.liveListings}`}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <AdminUserStatusBadge status={user.status} />
                      {user.role === "ADMIN" || user.id === currentAdminId ? (
                        <Badge tone="blue">ผู้ดูแลระบบ</Badge>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>
          )
        }
        detail={
          displayUser ? (
            <section className="flex flex-col gap-4 rounded-[16px] border border-border bg-surface p-5">
              <div className="flex items-start gap-4">
                <Avatar
                  src={displayUser.avatarUrl}
                  name={displayUser.name ?? `ผู้ใช้ ${shortHexId(displayUser.id)}`}
                  size={80}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <AdminUserStatusBadge status={displayUser.status} />
                    {isDisplayAdmin ? <Badge tone="blue">ผู้ดูแลระบบ</Badge> : null}
                    {displayUser.status !== "DELETED" ? (
                      displayUser.isChulaVerified ? (
                        <Badge tone="green">
                          <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>นิสิตจุฬาฯ ยืนยันแล้ว</span>
                        </Badge>
                      ) : (
                        <Badge tone="gray">ไม่ใช่อีเมลจุฬาฯ</Badge>
                      )
                    ) : null}
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <h2 className="text-[20px] leading-[28px] font-semibold text-text">
                      {displayUser.name ?? `ผู้ใช้ ${shortHexId(displayUser.id)}`}
                    </h2>
                    <button
                      type="button"
                      onClick={() => void handleCopyUuid(displayUser.id)}
                      title="คัดลอก User UUID"
                      className="inline-flex items-center gap-1 rounded-[8px] border border-border bg-surface-muted/70 px-2 py-0.5 text-[13px] font-medium text-text-muted hover:bg-surface-muted cursor-pointer"
                    >
                      <span>{shortHexId(displayUser.id)}</span>
                      {copiedId === displayUser.id ? (
                        <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </button>
                  </div>

                  <p className="mt-1 text-[13px] leading-[20px] text-text-muted md:text-[14px]">
                    {displayUser.googleShortName
                      ? `ชื่อจาก Google: ${displayUser.googleShortName} · `
                      : ""}
                    สมัคร {formatThaiDate(displayUser.createdAt)} · ใช้งานล่าสุด{" "}
                    {displayUser.lastActiveAt ? formatThaiShortDate(displayUser.lastActiveAt) : "—"}
                  </p>
                </div>
              </div>

              {displayUser.status === "BANNED" && displayUser.bannedReason ? (
                <AdminInfoNotice tone="danger">
                  แบนแล้ว · เหตุผลที่บันทึก: {ADMIN_REPORT_REASON_LABELS[displayUser.bannedReason]}
                </AdminInfoNotice>
              ) : null}

              {displayUser.upheldReports > 0 || displayUser.listingsRemovedByAdmin > 0 ? (
                <AdminInfoNotice tone="info">
                  รายงานที่ยืนยันแล้ว {displayUser.upheldReports} รายการ · ประกาศที่ถูกลบโดยผู้ดูแล{" "}
                  {displayUser.listingsRemovedByAdmin} รายการ
                </AdminInfoNotice>
              ) : null}

              <hr className="border-border" />

              <div className="flex flex-col gap-2.5">
                <h3 className="text-[17px] leading-[24px] font-semibold text-text">
                  ประกาศ ({loadingDetail && !activeDetail ? "…" : userListings.length})
                </h3>
                {loadingDetail && !activeDetail ? (
                  <p className="text-[14px] text-text-muted">กำลังโหลดรายการประกาศ…</p>
                ) : userListings.length === 0 ? (
                  <p className="text-[14px] text-text-muted">ไม่มีประกาศที่ยังอยู่ในระบบ</p>
                ) : (
                  userListings.map((item) => (
                    <Link
                      key={item.id}
                      href={`/admin/items?q=${encodeURIComponent(item.id)}&item=${encodeURIComponent(item.id)}`}
                      className="flex items-start gap-3 rounded-[12px] bg-bg p-3.5 hover:bg-surface-muted/80 transition-colors"
                    >
                      <div className="w-[140px] shrink-0 pt-0.5">
                        <AdminItemStatusBadge phase={item.phase} status={item.status} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[14px] leading-[22px] font-medium text-text">
                          {item.title}
                        </p>
                        <p className="mt-0.5 text-[13px] leading-[20px] text-text-muted">
                          {formatPriceThb(item.priceThb)} ·{" "}
                          {item.endedAt
                            ? `สิ้นสุด ${formatThaiShortDate(item.endedAt)}${
                                item.removalReason
                                  ? ` (${ADMIN_REMOVAL_REASON_LABELS[item.removalReason]})`
                                  : ""
                              }`
                            : `ลงประกาศ ${formatThaiShortDate(item.publishedAt)}`}
                        </p>
                      </div>
                    </Link>
                  ))
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                {displayUser.status !== "DELETED" ? (
                  <Button
                    variant="secondary"
                    size="lg"
                    disabled={mutating}
                    onClick={() => {
                      setDialogError(null);
                      setResetOpen(true);
                    }}
                  >
                    รีเซ็ตโปรไฟล์
                  </Button>
                ) : null}

                {displayUser.status === "ACTIVE" && !isDisplayAdmin ? (
                  <Button
                    variant="danger"
                    size="lg"
                    disabled={mutating}
                    onClick={() => {
                      setDialogError(null);
                      setBanOpen(true);
                    }}
                  >
                    แบนผู้ใช้
                  </Button>
                ) : null}

                <Link
                  href={`/admin/logs?actorId=${encodeURIComponent(displayUser.id)}`}
                  className={buttonClasses({ variant: "ghost", size: "lg" })}
                >
                  <FileSearch className="h-4 w-4" aria-hidden="true" />
                  <span>ดูบันทึกการใช้งาน</span>
                </Link>
              </div>

              {isDisplayAdmin && displayUser.status === "ACTIVE" ? (
                <AdminInfoNotice tone="info">
                  บัญชีผู้ดูแลระบบไม่สามารถถูกแบนได้
                </AdminInfoNotice>
              ) : null}

              <AdminAuditFooterNote />
            </section>
          ) : (
            <AdminDetailEmpty />
          )
        }
      />

      <AdminBanUserDialog
        open={banOpen}
        onClose={() => setBanOpen(false)}
        user={
          displayUser
            ? {
                id: displayUser.id,
                name: displayUser.name ?? `ผู้ใช้ ${shortHexId(displayUser.id)}`,
                liveListings: displayUser.liveListings,
                upheldReports: displayUser.upheldReports,
                accountAgeDays: accountAgeDaysFromIso(displayUser.createdAt, nowDate),
              }
            : null
        }
        totalListingsCount={userListings.length}
        loading={mutating}
        error={dialogError}
        onSubmit={handleBanSubmit}
      />

      <AdminResetProfileDialog
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        user={
          displayUser
            ? {
                id: displayUser.id,
                name: displayUser.name ?? `ผู้ใช้ ${shortHexId(displayUser.id)}`,
                googleShortName: displayUser.googleShortName,
              }
            : null
        }
        loading={mutating}
        error={dialogError}
        onSubmit={handleResetSubmit}
      />
    </div>
  );
}
