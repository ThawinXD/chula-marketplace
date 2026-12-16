"use client";

import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

export interface ToastOptions {
  /**
   * "success" (default): a confirmation near the bottom of the screen.
   * "alert": a warning pinned to the top, e.g. when a form can't be submitted yet.
   */
  tone?: "success" | "alert";
}

interface ToastContextValue {
  showToast: (message: string, options?: ToastOptions) => void;
}

interface ToastState {
  message: string;
  tone: "success" | "alert";
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((nextMessage: string, options?: ToastOptions) => {
    setToast({ message: nextMessage, tone: options?.tone ?? "success" });
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setToast(null);
      timerRef.current = null;
    }, 3000);
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const isAlert = toast?.tone === "alert";

  return (
    <ToastContext value={{ showToast }}>
      {children}
      {toast ? (
        <div
          className={[
            "pointer-events-none fixed inset-x-4 z-50 flex justify-center",
            isAlert
              ? "top-[calc(0.75rem+env(safe-area-inset-top))] md:top-20"
              : "bottom-[calc(6rem+env(safe-area-inset-bottom))] md:bottom-6",
          ].join(" ")}
        >
          <div
            role={isAlert ? "alert" : "status"}
            aria-live={isAlert ? "assertive" : "polite"}
            className={[
              "pointer-events-auto inline-flex max-w-[420px] items-center gap-2.5 rounded-[12px] bg-text px-4 py-3 text-on-primary shadow-lg",
              isAlert
                ? "w-full text-[13px] leading-[20px] md:w-auto md:text-[15px] md:leading-[22px]"
                : "text-[14px] leading-[20px] font-medium md:text-[15px] md:leading-[22px]",
            ].join(" ")}
          >
            {isAlert ? (
              <AlertTriangle className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#68d391]" aria-hidden="true" />
            )}
            <span>{toast.message}</span>
          </div>
        </div>
      ) : null}
    </ToastContext>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within a ToastProvider");
  }
  return ctx;
}
