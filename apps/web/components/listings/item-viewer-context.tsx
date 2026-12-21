"use client";

import { Check, Flag } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { Button } from "@/components/ui/button";
import { useSignedInHint } from "@/lib/header-profile";
import { ReportFlow } from "./report-flow";

interface ItemViewerContextValue {
  isOwner: boolean;
  reported: boolean;
  openReportFlow: () => void;
  setViewerRole: (info: { contactLoaded: boolean; isOwner: boolean }) => void;
}

const ItemViewerContext = createContext<ItemViewerContextValue | null>(null);

export function ItemViewerProvider({
  itemId,
  children,
}: {
  itemId: string;
  children: ReactNode;
}) {
  const signedInHint = useSignedInHint();
  const [prevSignedInHint, setPrevSignedInHint] = useState(signedInHint);
  const [viewerInfo, setViewerInfo] = useState<{ contactLoaded: boolean; isOwner: boolean }>({
    contactLoaded: !signedInHint,
    isOwner: false,
  });
  const [reported, setReported] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);

  if (prevSignedInHint !== signedInHint) {
    setPrevSignedInHint(signedInHint);
    setViewerInfo({ contactLoaded: !signedInHint, isOwner: false });
    if (!signedInHint) {
      setReportModalOpen(false);
    }
  }

  const setViewerRole = useCallback((info: { contactLoaded: boolean; isOwner: boolean }) => {
    setViewerInfo((prev) =>
      prev.contactLoaded === info.contactLoaded && prev.isOwner === info.isOwner ? prev : info,
    );
  }, []);

  const openReportFlow = useCallback(() => {
    if (viewerInfo.isOwner) return;
    setReportModalOpen(true);
  }, [viewerInfo.isOwner]);

  // Auto-open the report modal after returning from login (?report=1)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("report") !== "1") return;
    if (signedInHint && !viewerInfo.contactLoaded) return;

    const frame = window.requestAnimationFrame(() => {
      params.delete("report");
      const nextSearch = params.toString();
      const cleanedUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ""}${window.location.hash}`;
      window.history.replaceState(window.history.state, "", cleanedUrl);

      if (signedInHint && !viewerInfo.isOwner) {
        setReportModalOpen(true);
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [signedInHint, viewerInfo.contactLoaded, viewerInfo.isOwner]);

  const contextValue = useMemo<ItemViewerContextValue>(
    () => ({
      isOwner: viewerInfo.isOwner,
      reported,
      openReportFlow,
      setViewerRole,
    }),
    [viewerInfo.isOwner, reported, openReportFlow, setViewerRole],
  );

  return (
    <ItemViewerContext.Provider value={contextValue}>
      {children}
      <ReportFlow
        itemId={itemId}
        open={reportModalOpen}
        signedInHint={signedInHint}
        alreadyReported={reported}
        onClose={() => setReportModalOpen(false)}
        onMarkedReported={() => setReported(true)}
      />
    </ItemViewerContext.Provider>
  );
}

export function useOptionalItemViewer(): ItemViewerContextValue | null {
  return useContext(ItemViewerContext);
}

export function useItemViewer(): ItemViewerContextValue {
  const ctx = useContext(ItemViewerContext);
  if (!ctx) {
    throw new Error("useItemViewer must be used within ItemViewerProvider");
  }
  return ctx;
}

export function ReportDesktopButton() {
  const { isOwner, reported, openReportFlow } = useItemViewer();
  if (isOwner) return null;

  return (
    <Button
      variant="secondary"
      size="sm"
      onClick={openReportFlow}
      className="h-10 rounded-[10px] px-3.5 text-[15px] font-medium"
    >
      <Flag className="h-[18px] w-[18px]" aria-hidden="true" />
      <span>{reported ? "รายงานแล้ว" : "รายงาน"}</span>
    </Button>
  );
}

/**
 * Mobile-only line under the contact card's safety notice: a "report this listing" link, which
 * becomes a confirmation once the viewer has reported it. Hidden on the seller's own listing.
 */
export function ReportMobileFooter() {
  const viewer = useOptionalItemViewer();
  if (!viewer || viewer.isOwner) return null;
  const { reported, openReportFlow } = viewer;

  return (
    <div className="flex justify-center md:hidden">
      {reported ? (
        <p className="inline-flex items-center gap-1.5 text-[13px] leading-[20px] text-success">
          <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>คุณรายงานประกาศนี้แล้ว · ผู้ดูแลกำลังตรวจสอบ</span>
        </p>
      ) : (
        <button
          type="button"
          onClick={openReportFlow}
          className="inline-flex items-center gap-1.5 text-[13px] leading-[20px] text-text-muted hover:text-danger transition-colors cursor-pointer"
        >
          <Flag className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>รายงานประกาศนี้</span>
        </button>
      )}
    </div>
  );
}
