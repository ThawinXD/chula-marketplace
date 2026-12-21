"use client";

import type { Announcement, HealthStatus } from "@chula-marketplace/shared";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

const DISMISSED_KEY = "announcement:dismissed";
const STATUS_POLL_INTERVAL_MS = 60_000;
const MAX_TIMER_DELAY_MS = 2_147_483_000;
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
  const requestSeqRef = useRef(0);
  const dismissedId = useSyncExternalStore(
    subscribeDismissed,
    getDismissedSnapshot,
    () => null,
  );

  useEffect(() => {
    if (maintenanceBanner) return;
    let active = true;

    const refreshStatus = () => {
      const seq = ++requestSeqRef.current;
      fetch("/api/status", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : { status: "down", announcement: null }))
        .then((data: { status?: HealthStatus; announcement?: Announcement | null }) => {
          if (!active || requestSeqRef.current !== seq) return;
          setStatus(data.status ?? "down");
          setAnnouncement(data.announcement ?? null);
          setNowMs(Date.now());
        })
        .catch(() => {
          if (!active || requestSeqRef.current !== seq) return;
          setStatus("down");
          setAnnouncement(null);
          setNowMs(Date.now());
        });
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        refreshStatus();
      }
    };

    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        refreshStatus();
      }
    };

    const handlePoll = () => {
      if (document.visibilityState === "visible") {
        refreshStatus();
      }
    };

    refreshStatus();
    window.addEventListener("focus", refreshStatus);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pageshow", handlePageShow);
    window.addEventListener("online", refreshStatus);
    const pollInterval = window.setInterval(handlePoll, STATUS_POLL_INTERVAL_MS);

    return () => {
      active = false;
      window.removeEventListener("focus", refreshStatus);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pageshow", handlePageShow);
      window.removeEventListener("online", refreshStatus);
      window.clearInterval(pollInterval);
    };
  }, [maintenanceBanner]);

  useEffect(() => {
    if (maintenanceBanner || !announcement) return;
    const endsMs = Date.parse(announcement.endsAt);
    if (!Number.isFinite(endsMs) || nowMs >= endsMs) return;
    const remainingMs = endsMs - Date.now();
    const delayMs = remainingMs <= 0 ? 0 : Math.min(remainingMs + 50, MAX_TIMER_DELAY_MS);
    const timer = window.setTimeout(() => {
      setNowMs(Date.now());
    }, delayMs);
    return () => {
      window.clearTimeout(timer);
    };
  }, [maintenanceBanner, announcement, nowMs]);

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
