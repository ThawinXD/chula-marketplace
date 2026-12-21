"use client";

import type {
  AdminBanRequest,
  AdminItemSummary,
  AdminUser,
  AdminUserDetail,
  ProfileResetReason,
  UserStatus,
} from "@chula-marketplace/shared";
import { Check, Copy, Search, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  banAdminUserAction,
  fetchAdminUserDetailAction,
  queryAdminUsersAction,
  resetAdminUserProfileAction,
} from "@/app/admin/actions";
import { handleAdminAuthFailure } from "@/components/admin/admin-auth-redirect";
import { runSafeAction } from "@/lib/safe-action";
import { invalidateSearchSuggestions } from "@/lib/search-suggestions-client";
import {
  AdminAuditFooterNote,
  AdminItemStatusBadge,
  AdminUserStatusBadge,
} from "@/components/admin/admin-badges";
import { AdminBanUserDialog, AdminResetProfileDialog } from "@/components/admin/admin-dialogs";
import {
  AdminActionsRow,
  AdminDetailEmpty,
  AdminDetailHero,
  AdminDetailPanel,
  AdminDivider,
  AdminInfoNotice,
  AdminListMessage,
  AdminListPanel,
  AdminListRow,
  AdminPageHeader,
  AdminSearchBox,
  AdminSectionTitle,
  AdminSplitLayout,
} from "@/components/admin/admin-primitives";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClasses } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { useToast } from "@/components/ui/toast";
import {
  ADMIN_REMOVAL_REASON_SHORT,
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

/** "ลบ 4 ธ.ค. (หลอกลวง)", "สิ้นสุด 2 ธ.ค." or "ลงประกาศ 4 ธ.ค." for a row of the user's listings. */
function userListingDateLine(item: AdminItemSummary): string {
  if (!item.endedAt) return `ลงประกาศ ${formatThaiShortDate(item.publishedAt)}`;
  const reason = item.removalReason ? ` (${ADMIN_REMOVAL_REASON_SHORT[item.removalReason]})` : "";
  const verb = item.status === "REMOVED_BY_ADMIN" ? "ลบ" : "สิ้นสุด";
  return `${verb} ${formatThaiShortDate(item.endedAt)}${reason}`;
}

function replaceUsersUrl(params: {
  q?: string;
  status?: UserStatus;
  user?: string;
}) {
  if (typeof window === "undefined") return;
  const sp = new URLSearchParams();
  if (params.q) sp.set("q", params.q);
  if (params.status) sp.set("status", params.status);
  if (params.user) sp.set("user", params.user);
  const qs = sp.toString();
  const target = qs ? `/admin/users?${qs}` : "/admin/users";
  try {
    window.history.replaceState(window.history.state, "", target);
  } catch {
    // Ignore history restrictions in synthetic test environments
  }
}

export function AdminUsersClient({
  currentAdminId,
  initialUsers,
  initialDetail,
  initialSelectedId,
  initialQuery,
  nowIso,
}: {
  currentAdminId?: string;
  initialUsers: AdminUser[];
  initialDetail: AdminUserDetail | null;
  initialSelectedId?: string | null;
  initialQuery: { q: string; status?: UserStatus };
  nowIso: string;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const nowDate = useMemo(() => new Date(nowIso), [nowIso]);

  const resolvedInitialId =
    initialSelectedId ?? initialDetail?.user.id ?? initialUsers[0]?.id ?? null;

  const [users, setUsers] = useState<AdminUser[]>(initialUsers);
  const [searchInput, setSearchInput] = useState(initialQuery.q);
  const [statusFilter, setStatusFilter] = useState<UserStatus | undefined>(initialQuery.status);
  const [selectedId, setSelectedId] = useState<string | null>(resolvedInitialId);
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

  const querySeqRef = useRef(0);
  const detailSeqRef = useRef(0);

  const routeKey = JSON.stringify([
    initialQuery.q,
    initialQuery.status ?? "",
    initialSelectedId ?? "",
  ]);
  const [prevRouteKey, setPrevRouteKey] = useState(routeKey);
  const [prevServerSnapshot, setPrevServerSnapshot] = useState(() => ({
    users: initialUsers,
    detail: initialDetail,
  }));

  if (routeKey !== prevRouteKey) {
    setPrevRouteKey(routeKey);
    setPrevServerSnapshot({ users: initialUsers, detail: initialDetail });
    setUsers(initialUsers);
    setSearchInput(initialQuery.q);
    setStatusFilter(initialQuery.status);
    setSelectedId(resolvedInitialId);
    setDetailCache(initialDetail ? { [initialDetail.user.id]: initialDetail } : {});
    setLoadingDetail(false);
    setBannerError(null);
    setDialogError(null);
    setBanOpen(false);
    setResetOpen(false);
  } else if (
    prevServerSnapshot.users !== initialUsers ||
    prevServerSnapshot.detail !== initialDetail
  ) {
    setPrevServerSnapshot({ users: initialUsers, detail: initialDetail });
    setUsers(initialUsers);
    setSearchInput(initialQuery.q);
    setStatusFilter(initialQuery.status);
    setSelectedId(resolvedInitialId);
    if (initialDetail) {
      const detail = initialDetail;
      setDetailCache((prev) => ({ ...prev, [detail.user.id]: detail }));
    }
  }

  useEffect(() => {
    querySeqRef.current += 1;
    detailSeqRef.current += 1;
  }, [routeKey]);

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
    if (!force && detailCache[userId] !== undefined) {
      detailSeqRef.current += 1;
      setLoadingDetail(false);
      return;
    }
    const seq = ++detailSeqRef.current;
    setLoadingDetail(true);
    const res = await runSafeAction(() => fetchAdminUserDetailAction(userId));
    if (detailSeqRef.current !== seq) return;
    setLoadingDetail(false);
    if (!res.ok && handleAdminAuthFailure(router, res.code, "/admin/users")) {
      return;
    }
    setDetailCache((prev) => ({
      ...prev,
      [userId]: res.ok ? res.data : "missing",
    }));
  }

  function runQuery(
    next: { q: string; status?: UserStatus },
    preferId?: string,
    options?: { preserveBanner?: boolean },
  ) {
    if (!options?.preserveBanner) setBannerError(null);
    const trimmed = next.q.trim();
    const seq = ++querySeqRef.current;
    replaceUsersUrl({ q: trimmed, status: next.status, user: preferId });
    startSearchTransition(async () => {
      const res = await runSafeAction(() =>
        queryAdminUsersAction({
          q: trimmed || undefined,
          status: next.status,
        }),
      );
      if (querySeqRef.current !== seq) return;
      if (!res.ok) {
        if (handleAdminAuthFailure(router, res.code, "/admin/users")) {
          return;
        }
        setBannerError(adminErrorCopy(res.code, "user"));
        return;
      }
      setUsers(res.data.users);
      const nextSelected =
        (preferId && res.data.users.some((u) => u.id === preferId)
          ? preferId
          : res.data.users[0]?.id) ?? null;
      setSelectedId(nextSelected);
      replaceUsersUrl({ q: trimmed, status: next.status, user: nextSelected ?? undefined });
      if (nextSelected) {
        void loadDetail(nextSelected, true);
      } else {
        detailSeqRef.current += 1;
        setLoadingDetail(false);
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
    replaceUsersUrl({ q: searchInput.trim(), status: statusFilter, user: user.id });
    void loadDetail(user.id);
  }

  function refreshCurrent(userId: string, options?: { preserveBanner?: boolean }) {
    setDetailCache((prev) => {
      const next = { ...prev };
      delete next[userId];
      return next;
    });
    runQuery({ q: searchInput, status: statusFilter }, userId, options);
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
      const res = await runSafeAction(() => banAdminUserAction(userId, body));
      if (res.ok) {
        if (res.data.removedItemIds.length > 0) {
          invalidateSearchSuggestions();
        }
        setBanOpen(false);
        showToast(`แบนผู้ใช้แล้ว ลบประกาศ ${res.data.removedItemIds.length} รายการ`);
        refreshCurrent(userId);
        return;
      }
      if (handleAdminAuthFailure(router, res.code, "/admin/users")) {
        setBanOpen(false);
        return;
      }
      if (res.code === "INVALID_STATE" || res.code === "NOT_FOUND") {
        setBanOpen(false);
        setBannerError(adminErrorCopy(res.code, "user"));
        refreshCurrent(userId, { preserveBanner: true });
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
      const res = await runSafeAction(() => resetAdminUserProfileAction(userId, reason));
      if (res.ok) {
        setResetOpen(false);
        showToast("รีเซ็ตโปรไฟล์แล้ว");
        refreshCurrent(userId);
        return;
      }
      if (handleAdminAuthFailure(router, res.code, "/admin/users")) {
        setResetOpen(false);
        return;
      }
      if (res.code === "INVALID_STATE" || res.code === "NOT_FOUND") {
        setResetOpen(false);
        setBannerError(adminErrorCopy(res.code, "user"));
        refreshCurrent(userId, { preserveBanner: true });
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
          <AdminSearchBox
            value={searchInput}
            onChange={setSearchInput}
            onSubmit={handleSearchSubmit}
            onClear={() => {
              setSearchInput("");
              runQuery({ q: "", status: statusFilter });
            }}
            placeholder="ค้นหาชื่อหรือรหัสผู้ใช้"
            icon={<Search className="h-5 w-5" aria-hidden="true" />}
            clearIcon={<X className="h-3.5 w-3.5" />}
          />
        }
        list={
          searching ? (
            <AdminListMessage>กำลังค้นหาผู้ใช้…</AdminListMessage>
          ) : users.length === 0 ? (
            <AdminListMessage>ไม่พบผู้ใช้ตามเงื่อนไขที่ค้นหา</AdminListMessage>
          ) : (
            <AdminListPanel>
              {users.map((user) => {
                const displayName = user.name ?? `ผู้ใช้ ${shortHexId(user.id)}`;
                const ageDays = accountAgeDaysFromIso(user.createdAt, nowDate);
                return (
                  <AdminListRow
                    key={user.id}
                    selected={selectedSummary?.id === user.id}
                    onClick={() => handleSelectRow(user)}
                    media={<Avatar src={user.avatarUrl} name={displayName} size={48} />}
                    title={displayName}
                    subtitle={
                      user.status === "DELETED"
                        ? "ลบบัญชีแล้ว"
                        : user.status === "BANNED"
                          ? `${shortHexId(user.id)} · ถูกแบน`
                          : `${shortHexId(user.id)} · ${
                              user.isChulaVerified ? "นิสิตจุฬาฯ" : formatAccountAgeDaysThai(ageDays)
                            } · ประกาศ ${user.liveListings}`
                    }
                    status={
                      <>
                        <AdminUserStatusBadge status={user.status} />
                        {user.role === "ADMIN" || user.id === currentAdminId ? (
                          <Badge tone="blue">ผู้ดูแลระบบ</Badge>
                        ) : null}
                      </>
                    }
                  />
                );
              })}
            </AdminListPanel>
          )
        }
        detail={
          displayUser ? (
            <AdminDetailPanel>
              <AdminDetailHero
                media={
                  <Avatar
                    src={displayUser.avatarUrl}
                    name={displayUser.name ?? `ผู้ใช้ ${shortHexId(displayUser.id)}`}
                    size={112}
                  />
                }
                badges={
                  <>
                    <AdminUserStatusBadge status={displayUser.status} />
                    {isDisplayAdmin ? <Badge tone="blue">ผู้ดูแลระบบ</Badge> : null}
                    {displayUser.status !== "DELETED" ? (
                      displayUser.isChulaVerified ? (
                        <Badge tone="green">นิสิตจุฬาฯ ยืนยันแล้ว</Badge>
                      ) : (
                        <Badge tone="gray">ไม่ใช่อีเมลจุฬาฯ</Badge>
                      )
                    ) : null}
                  </>
                }
                title={displayUser.name ?? `ผู้ใช้ ${shortHexId(displayUser.id)}`}
                titleAside={
                  <button
                    type="button"
                    onClick={() => void handleCopyUuid(displayUser.id)}
                    title="คัดลอก User UUID"
                    className="inline-flex cursor-pointer items-center gap-1 rounded-[8px] bg-surface-muted px-2 py-0.5 text-[15px] leading-[22px] font-bold text-text-muted hover:bg-border/60"
                  >
                    <span>{shortHexId(displayUser.id)}</span>
                    {copiedId === displayUser.id ? (
                      <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>
                }
                meta={
                  <>
                    {displayUser.googleShortName
                      ? `ชื่อจาก Google: ${displayUser.googleShortName} · `
                      : ""}
                    สมัคร {formatThaiDate(displayUser.createdAt)} · ใช้งานล่าสุด{" "}
                    {displayUser.lastActiveAt ? formatThaiShortDate(displayUser.lastActiveAt) : "—"}
                  </>
                }
              />

              <AdminDivider />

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

              <div className="flex flex-col gap-[18px]">
                <AdminSectionTitle>
                  ประกาศ ({loadingDetail && !activeDetail ? "…" : userListings.length})
                </AdminSectionTitle>
                {loadingDetail && !activeDetail ? (
                  <p className="text-[15px] text-text-muted">กำลังโหลดรายการประกาศ…</p>
                ) : userListings.length === 0 ? (
                  <p className="text-[15px] text-text-muted">ไม่มีประกาศที่ยังอยู่ในระบบ</p>
                ) : (
                  userListings.map((item) => (
                    <Link
                      key={item.id}
                      href={`/admin/items?q=${encodeURIComponent(item.id)}&item=${encodeURIComponent(item.id)}`}
                      className="flex items-start gap-3 rounded-[12px] bg-bg px-3.5 py-3 transition-colors hover:bg-surface-muted/80"
                    >
                      <div className="w-[140px] shrink-0">
                        <AdminItemStatusBadge phase={item.phase} status={item.status} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[15px] leading-[22px] text-text">
                          {item.title}
                        </p>
                        <p className="mt-0.5 text-[15px] leading-[22px] text-text-muted">
                          {formatPriceThb(item.priceThb)} · {userListingDateLine(item)}
                        </p>
                      </div>
                    </Link>
                  ))
                )}
              </div>

              <AdminActionsRow>
                {displayUser.status !== "DELETED" ? (
                  <Button
                    variant="secondary"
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
                  className={buttonClasses({ variant: "ghost" })}
                >
                  ดูบันทึกการใช้งาน
                </Link>
              </AdminActionsRow>

              {isDisplayAdmin && displayUser.status === "ACTIVE" ? (
                <AdminInfoNotice tone="info">
                  บัญชีผู้ดูแลระบบไม่สามารถถูกแบนได้
                </AdminInfoNotice>
              ) : null}

              <AdminAuditFooterNote />
            </AdminDetailPanel>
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
                avatarUrl: displayUser.avatarUrl,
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
                avatarUrl: displayUser.avatarUrl,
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
