"use client";

import type { AdminItemDetail } from "@chula-marketplace/shared";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fetchAdminItemDetailAction } from "@/app/admin/actions";

const MAX_PARALLEL = 3;

/**
 * Rows loaded in the background for list decoration. Each is a request to the home server, so
 * long lists fall back to their plain row text past this many; the selected row always loads.
 */
export const MAX_BACKGROUND_DETAILS = 20;

export type AdminItemDetailMap = Readonly<Record<string, AdminItemDetail | "missing">>;

/**
 * Loads the admin detail of every listing in `itemIds` (first IDs first, at most three requests
 * at a time) and caches it, so list rows can show the cover, seller and price that the list
 * endpoints don't return. A listing that can't be loaded is cached as "missing".
 */
export function useAdminItemDetails(
  itemIds: readonly string[],
  onAuthFailure?: (code: string) => void,
) {
  const [details, setDetails] = useState<AdminItemDetailMap>({});
  const [revision, setRevision] = useState(0);
  const inFlight = useRef(new Set<string>());
  const generationRef = useRef(new Map<string, number>());
  const disposedRef = useRef(false);
  const onAuthFailureRef = useRef(onAuthFailure);

  useEffect(() => {
    disposedRef.current = false;
    const active = inFlight.current;
    return () => {
      disposedRef.current = true;
      active.clear();
    };
  }, []);

  useEffect(() => {
    onAuthFailureRef.current = onAuthFailure;
  }, [onAuthFailure]);

  const key = Array.from(new Set(itemIds)).join(",");
  const ids = useMemo(() => (key ? key.split(",") : []), [key]);

  useEffect(() => {
    const queue = ids.filter((id) => details[id] === undefined && !inFlight.current.has(id));
    if (queue.length === 0) return;
    for (const id of queue) inFlight.current.add(id);

    let next = 0;
    async function worker() {
      while (next < queue.length) {
        const id = queue[next++]!;
        const reqGen = generationRef.current.get(id) ?? 0;
        let value: AdminItemDetail | "missing" = "missing";
        try {
          const res = await fetchAdminItemDetailAction(id);
          if (!res.ok) {
            onAuthFailureRef.current?.(res.code);
          }
          value = res.ok ? res.data : "missing";
        } catch {
          value = "missing";
        }
        if (disposedRef.current || (generationRef.current.get(id) ?? 0) !== reqGen) {
          continue;
        }
        inFlight.current.delete(id);
        setDetails((prev) => ({ ...prev, [id]: value }));
      }
    }
    for (let i = 0; i < Math.min(MAX_PARALLEL, queue.length); i++) void worker();
  }, [ids, details, revision]);

  /** Drops a cached listing so it is fetched again (superseding any in-flight request). */
  const invalidate = useCallback((itemId: string) => {
    const nextGen = (generationRef.current.get(itemId) ?? 0) + 1;
    generationRef.current.set(itemId, nextGen);
    inFlight.current.delete(itemId);
    setDetails((prev) => {
      if (prev[itemId] === undefined) return prev;
      const copy = { ...prev };
      delete copy[itemId];
      return copy;
    });
    setRevision((r) => r + 1);
  }, []);

  const get = useCallback(
    (itemId: string | null | undefined): AdminItemDetail | null => {
      if (!itemId) return null;
      const value = details[itemId];
      return value && value !== "missing" ? value : null;
    },
    [details],
  );

  return { details, get, invalidate };
}
