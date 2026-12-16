"use client";

import { CheckCircle2 } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

interface ToastContextValue {
  showToast: (message: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((nextMessage: string) => {
    setMessage(nextMessage);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setMessage(null);
      timerRef.current = null;
    }, 3000);
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  return (
    <ToastContext value={{ showToast }}>
      {children}
      {message ? (
        <div className="pointer-events-none fixed inset-x-4 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-50 flex justify-center md:bottom-6">
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-auto inline-flex max-w-[420px] items-center gap-2 rounded-[12px] bg-text px-4 py-3 text-[14px] leading-[20px] font-medium text-on-primary shadow-lg md:text-[15px] md:leading-[22px]"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#68d391]" aria-hidden="true" />
            <span>{message}</span>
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
