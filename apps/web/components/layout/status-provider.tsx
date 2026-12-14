"use client";

import type { Announcement, HealthStatus } from "@chula-marketplace/shared";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

const DISMISSED_KEY = "announcement:dismissed";
const dismissedListeners = new Set<() => void>();

function subscribeDismissed(callback: () => void): () => void {
  dismissedListeners.add(callback);
  const onStorage = (e: StorageEvent) => {
    if (e.key === DISMISSED_KEY) callback();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    dismissedListeners.delete(callback);
    window.removeEventListener("storage", onStorage);
  };
}

function getDismissedSnapshot(): string | null {
  try {
    return window.localStorage.getItem(DISMISSED_KEY);
  } catch {
    return null;
  }
}

export interface SiteStatusContextValue {
  status: HealthStatus;
  maintenanceBanner: string | null;
  announcement: Announcement | null;
  isOffline: boolean;
  isSearchDegraded: boolean;
  dismissAnnouncement: (id: string) => void;
}

const SiteStatusContext = createContext<SiteStatusContextValue>({
  status: "ok",
  maintenanceBanner: null,
  announcement: null,
  isOffline: false,
  isSearchDegraded: false,
  dismissAnnouncement: () => {},
});

export function StatusProvider({
  maintenanceBanner,
  children,
}: {
  maintenanceBanner: string | null;
  children: ReactNode;
}) {
  const [status, setStatus] = useState<HealthStatus>(maintenanceBanner ? "down" : "ok");
  const [announcement, setAnnouncement] = useState<Announcement | null>(null);
  const [nowMs, setNowMs] = useState<number>(0);
  const dismissedId = useSyncExternalStore(
    subscribeDismissed,
    getDismissedSnapshot,
    () => null,
  );

  useEffect(() => {
    if (maintenanceBanner) return;
    let active = true;
    fetch("/api/status", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : { status: "down", announcement: null }))
      .then((data: { status?: HealthStatus; announcement?: Announcement | null }) => {
        if (!active) return;
        setStatus(data.status ?? "down");
        setAnnouncement(data.announcement ?? null);
        setNowMs(Date.now());
      })
      .catch(() => {
        if (!active) return;
        setStatus("down");
        setAnnouncement(null);
      });
    return () => {
      active = false;
    };
  }, [maintenanceBanner]);

  const dismissAnnouncement = useCallback((id: string) => {
    try {
      window.localStorage.setItem(DISMISSED_KEY, id);
    } catch {
      // Ignore storage write errors
    }
    for (const listener of dismissedListeners) {
      listener();
    }
  }, []);

  const visibleAnnouncement =
    !maintenanceBanner &&
    status !== "down" &&
    announcement &&
    Date.parse(announcement.endsAt) > nowMs &&
    (!announcement.dismissible || dismissedId !== announcement.id)
      ? announcement
      : null;

  const isOffline = Boolean(maintenanceBanner) || status === "down";
  const isSearchDegraded = !isOffline && status === "degraded";

  return (
    <SiteStatusContext
      value={{
        status,
        maintenanceBanner,
        announcement: visibleAnnouncement,
        isOffline,
        isSearchDegraded,
        dismissAnnouncement,
      }}
    >
      {children}
    </SiteStatusContext>
  );
}

export function useSiteStatus(): SiteStatusContextValue {
  return useContext(SiteStatusContext);
}
