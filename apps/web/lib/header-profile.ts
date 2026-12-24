"use client";

import { useEffect, useSyncExternalStore } from "react";
import { clearAllListingDrafts } from "./draft-storage";

export interface HeaderProfileSummary {
  displayName: string | null;
  avatarUrl: string | null;
}

const AUTH_SYNC_STORAGE_KEY = "chula-mp:auth-sync";
const REVALIDATE_MIN_INTERVAL_MS = 5_000;
export const NAVIGATION_CHECK_INTERVAL_MS = 60_000;

let cachedProfile: HeaderProfileSummary | null = null;
let cachedUnreadNotifications = 0;
let unreadRevision = 0;
let hasFetchedForCurrentSession = false;
let inFlightPromise: Promise<void> | null = null;
let clientForcedSignedOut = false;
let lastValidatedAt = 0;
let lastRequestedAt = 0;
let activeProfileMounts = 0;
let browserListenersAttached = false;

const listeners = new Set<() => void>();

function normalizeUnreadCount(raw: unknown): number {
  return typeof raw === "number" && Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0;
}

function resetUnreadState(): void {
  cachedUnreadNotifications = 0;
  unreadRevision += 1;
}

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

function hasRawSignedInCookie(): boolean {
  if (typeof document === "undefined") return false;
  return document.cookie.split(";").some((entry) => entry.trim().startsWith("__Host-signed-in=1"));
}

function broadcastAuthSync(kind: "in" | "out"): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      AUTH_SYNC_STORAGE_KEY,
      JSON.stringify({ kind, at: Date.now() }),
    );
  } catch {
    // Ignore storage errors (SSR, private browsing, quota)
  }
}

function syncFromBrowserState(forceRevalidate: boolean): void {
  const rawSignedIn = hasRawSignedInCookie();
  if (!rawSignedIn) {
    if (
      cachedProfile !== null ||
      cachedUnreadNotifications !== 0 ||
      hasFetchedForCurrentSession ||
      clientForcedSignedOut
    ) {
      cachedProfile = null;
      resetUnreadState();
      hasFetchedForCurrentSession = false;
      clientForcedSignedOut = false;
      lastValidatedAt = 0;
      lastRequestedAt = 0;
      emitChange();
    }
    return;
  }

  if (clientForcedSignedOut) {
    return;
  }

  if (!hasFetchedForCurrentSession) {
    emitChange();
    if (activeProfileMounts > 0) {
      void fetchHeaderProfileOnce();
    }
    return;
  }

  if (
    activeProfileMounts > 0 &&
    (forceRevalidate || Date.now() - lastValidatedAt >= REVALIDATE_MIN_INTERVAL_MS)
  ) {
    void fetchHeaderProfileOnce(true);
  }
}

function handleWindowFocus(): void {
  syncFromBrowserState(false);
}

function handleVisibilityChange(): void {
  if (typeof document !== "undefined" && document.visibilityState === "visible") {
    syncFromBrowserState(false);
  }
}

function handlePageShow(event: PageTransitionEvent): void {
  if (event.persisted) {
    syncFromBrowserState(true);
  }
}

function handleStorage(event: StorageEvent): void {
  if (event.key !== AUTH_SYNC_STORAGE_KEY || !event.newValue) return;
  let parsed: { kind?: string } | null = null;
  try {
    parsed = JSON.parse(event.newValue) as { kind?: string } | null;
  } catch {
    return;
  }
  if (parsed?.kind === "out") {
    cachedProfile = null;
    resetUnreadState();
    hasFetchedForCurrentSession = false;
    clientForcedSignedOut = hasRawSignedInCookie();
    lastValidatedAt = 0;
    lastRequestedAt = 0;
    emitChange();
    return;
  }
  if (parsed?.kind === "in") {
    // The old unread count stays until the reload below replaces it.
    cachedProfile = null;
    hasFetchedForCurrentSession = false;
    clientForcedSignedOut = false;
    lastValidatedAt = 0;
    lastRequestedAt = 0;
    emitChange();
    if (hasRawSignedInCookie() && activeProfileMounts > 0) {
      // Not broadcast back: the other tab would reload and answer in turn, without end.
      void fetchHeaderProfileOnce(true, false);
    }
  }
}

function attachBrowserListeners(): void {
  if (browserListenersAttached || typeof window === "undefined") return;
  browserListenersAttached = true;
  window.addEventListener("focus", handleWindowFocus);
  document.addEventListener("visibilitychange", handleVisibilityChange);
  window.addEventListener("pageshow", handlePageShow);
  window.addEventListener("storage", handleStorage);
}

function detachBrowserListeners(): void {
  if (!browserListenersAttached || typeof window === "undefined") return;
  browserListenersAttached = false;
  window.removeEventListener("focus", handleWindowFocus);
  document.removeEventListener("visibilitychange", handleVisibilityChange);
  window.removeEventListener("pageshow", handlePageShow);
  window.removeEventListener("storage", handleStorage);
}

function subscribe(listener: () => void): () => void {
  if (listeners.size === 0) {
    attachBrowserListeners();
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      detachBrowserListeners();
    }
  };
}

function readSignedInHint(): boolean {
  if (typeof document === "undefined" || clientForcedSignedOut) return false;
  return hasRawSignedInCookie();
}

function getProfileSnapshot(): HeaderProfileSummary | null {
  return cachedProfile;
}

function getUnreadSnapshot(): number {
  return cachedUnreadNotifications;
}

export function setHeaderProfile(summary: HeaderProfileSummary): void {
  cachedProfile = summary;
  hasFetchedForCurrentSession = true;
  clientForcedSignedOut = false;
  lastValidatedAt = Date.now();
  broadcastAuthSync("in");
  emitChange();
}

export function setUnreadNotifications(count: number): void {
  const next = normalizeUnreadCount(count);
  unreadRevision += 1;
  if (cachedUnreadNotifications === next) return;
  cachedUnreadNotifications = next;
  emitChange();
}

export function clearHeaderProfile(): void {
  cachedProfile = null;
  resetUnreadState();
  hasFetchedForCurrentSession = false;
  clientForcedSignedOut = hasRawSignedInCookie();
  lastValidatedAt = 0;
  lastRequestedAt = 0;
  broadcastAuthSync("out");
  emitChange();
}

export async function performLogout(): Promise<void> {
  try {
    await fetch("/api/auth/logout", { method: "POST" });
  } finally {
    clearHeaderProfile();
    clearAllListingDrafts();
  }
}

export function resetHeaderProfileTestState(): void {
  cachedProfile = null;
  resetUnreadState();
  hasFetchedForCurrentSession = false;
  inFlightPromise = null;
  clientForcedSignedOut = false;
  lastValidatedAt = 0;
  lastRequestedAt = 0;
  activeProfileMounts = 0;
  listeners.clear();
  detachBrowserListeners();
}

async function fetchHeaderProfileOnce(revalidate = false, broadcast = true): Promise<void> {
  if (inFlightPromise) return inFlightPromise;
  const wasCached = cachedProfile !== null;
  const requestUnreadRevision = unreadRevision;
  hasFetchedForCurrentSession = true;
  lastRequestedAt = Date.now();

  inFlightPromise = fetch("/api/me", { cache: "no-store" })
    .then(async (res) => {
      if (res.status === 401) {
        clearHeaderProfile();
        return;
      }
      if (!res.ok) {
        // Allow retry on transient failures on next mount/navigation
        if (!revalidate) {
          hasFetchedForCurrentSession = false;
        }
        return;
      }
      const data = (await res.json().catch(() => null)) as
        | (HeaderProfileSummary & { unreadNotifications?: unknown })
        | null;
      if (data && typeof data === "object" && "avatarUrl" in data) {
        lastValidatedAt = Date.now();
        cachedProfile = {
          displayName: typeof data.displayName === "string" ? data.displayName : null,
          avatarUrl: typeof data.avatarUrl === "string" ? data.avatarUrl : null,
        };
        if (requestUnreadRevision === unreadRevision) {
          cachedUnreadNotifications = normalizeUnreadCount(data.unreadNotifications);
        }
        if (!wasCached && broadcast) {
          broadcastAuthSync("in");
        }
        emitChange();
      }
    })
    .catch(() => {
      if (!revalidate) {
        hasFetchedForCurrentSession = false;
      }
    })
    .finally(() => {
      inFlightPromise = null;
    });

  return inFlightPromise;
}

export function revalidateAfterNavigation(): void {
  if (!readSignedInHint() || !hasFetchedForCurrentSession) return;
  if (Date.now() - lastRequestedAt < NAVIGATION_CHECK_INTERVAL_MS) return;
  void fetchHeaderProfileOnce(true);
}

/**
 * Reads `__Host-signed-in=1` without fetching `/api/me`, updating immediately
 * when `clearHeaderProfile()`, `setHeaderProfile()`, or cross-tab auth changes run.
 */
export function useSignedInHint(): boolean {
  return useSyncExternalStore(subscribe, readSignedInHint, () => false);
}

/**
 * Provides the signed-in state from `__Host-signed-in=1` and fetches the user's
 * non-PII `{ displayName, avatarUrl, unreadNotifications }` summary from `/api/me` on the client
 * without marking cached public pages dynamic.
 */
export function useHeaderProfile(): {
  signedIn: boolean;
  headerProfile: HeaderProfileSummary | null;
  unreadNotifications: number;
} {
  const signedIn = useSignedInHint();
  const headerProfile = useSyncExternalStore(subscribe, getProfileSnapshot, () => null);
  const unreadNotifications = useSyncExternalStore(subscribe, getUnreadSnapshot, () => 0);

  useEffect(() => {
    activeProfileMounts += 1;
    return () => {
      activeProfileMounts = Math.max(0, activeProfileMounts - 1);
    };
  }, []);

  useEffect(() => {
    if (!readSignedInHint()) {
      if (
        cachedProfile !== null ||
        cachedUnreadNotifications !== 0 ||
        hasFetchedForCurrentSession
      ) {
        cachedProfile = null;
        resetUnreadState();
        hasFetchedForCurrentSession = false;
        lastValidatedAt = 0;
        lastRequestedAt = 0;
        emitChange();
      }
      return;
    }
    if (!hasFetchedForCurrentSession) {
      void fetchHeaderProfileOnce();
    }
  }, [signedIn]);

  return { signedIn, headerProfile, unreadNotifications };
}
