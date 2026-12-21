"use client";

import { useEffect, useSyncExternalStore } from "react";
import { clearAllListingDrafts } from "./draft-storage";

export interface HeaderProfileSummary {
  displayName: string | null;
  avatarUrl: string | null;
}

let cachedProfile: HeaderProfileSummary | null = null;
let hasFetchedForCurrentSession = false;
let inFlightPromise: Promise<void> | null = null;
let clientForcedSignedOut = false;

const listeners = new Set<() => void>();

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function readSignedInHint(): boolean {
  if (typeof document === "undefined" || clientForcedSignedOut) return false;
  return document.cookie.split(";").some((entry) => entry.trim().startsWith("__Host-signed-in=1"));
}

function getProfileSnapshot(): HeaderProfileSummary | null {
  return cachedProfile;
}

export function setHeaderProfile(summary: HeaderProfileSummary): void {
  cachedProfile = summary;
  hasFetchedForCurrentSession = true;
  clientForcedSignedOut = false;
  emitChange();
}

export function clearHeaderProfile(): void {
  cachedProfile = null;
  hasFetchedForCurrentSession = false;
  clientForcedSignedOut = true;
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
  hasFetchedForCurrentSession = false;
  inFlightPromise = null;
  clientForcedSignedOut = false;
}

async function fetchHeaderProfileOnce(): Promise<void> {
  if (inFlightPromise) return inFlightPromise;
  hasFetchedForCurrentSession = true;

  inFlightPromise = fetch("/api/me", { cache: "no-store" })
    .then(async (res) => {
      if (res.status === 401) {
        cachedProfile = null;
        emitChange();
        return;
      }
      if (!res.ok) {
        // Allow retry on transient failures on next mount/navigation
        hasFetchedForCurrentSession = false;
        return;
      }
      const data = (await res.json().catch(() => null)) as HeaderProfileSummary | null;
      if (data && typeof data === "object" && "avatarUrl" in data) {
        cachedProfile = {
          displayName: typeof data.displayName === "string" ? data.displayName : null,
          avatarUrl: typeof data.avatarUrl === "string" ? data.avatarUrl : null,
        };
        emitChange();
      }
    })
    .catch(() => {
      hasFetchedForCurrentSession = false;
    })
    .finally(() => {
      inFlightPromise = null;
    });

  return inFlightPromise;
}

/**
 * Reads `__Host-signed-in=1` without fetching `/api/me`, updating immediately
 * when `clearHeaderProfile()` or `setHeaderProfile()` runs.
 */
export function useSignedInHint(): boolean {
  return useSyncExternalStore(subscribe, readSignedInHint, () => false);
}

/**
 * Provides the signed-in state from `__Host-signed-in=1` and fetches the user's
 * non-PII `{ displayName, avatarUrl }` summary from `/api/me` on the client
 * without marking cached public pages dynamic.
 */
export function useHeaderProfile(): {
  signedIn: boolean;
  headerProfile: HeaderProfileSummary | null;
} {
  const signedIn = useSignedInHint();
  const headerProfile = useSyncExternalStore(subscribe, getProfileSnapshot, () => null);

  useEffect(() => {
    if (!signedIn) {
      if (cachedProfile !== null || hasFetchedForCurrentSession) {
        clearHeaderProfile();
      }
      return;
    }
    if (!hasFetchedForCurrentSession) {
      void fetchHeaderProfileOnce();
    }
  }, [signedIn]);

  return { signedIn, headerProfile };
}
