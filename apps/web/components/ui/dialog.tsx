"use client";

import { X } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { Button } from "./button";

function useOverlayLock(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);
}

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  dismissible?: boolean;
  maxWidthClass?: string;
}

export function Dialog({
  open,
  onClose,
  title,
  children,
  dismissible = true,
  maxWidthClass = "max-w-[440px]",
}: DialogProps) {
  useOverlayLock(open, dismissible ? onClose : () => {});
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-scrim p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (dismissible && e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={[
          "relative w-full rounded-[20px] bg-surface p-6 shadow-xl border border-border max-h-[90vh] overflow-y-auto",
          maxWidthClass,
        ].join(" ")}
      >
        {title ? (
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="text-[17px] leading-[26px] font-semibold text-text">{title}</h2>
            {dismissible ? (
              <button
                type="button"
                onClick={onClose}
                aria-label="ปิด"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full text-text-muted hover:bg-surface-muted cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            ) : null}
          </div>
        ) : null}
        {children}
      </div>
    </div>
  );
}

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  headerAction?: ReactNode;
  hideCloseButton?: boolean;
  headerDivider?: boolean;
  footerDivider?: boolean;
  titleSize?: "md" | "lg";
  panelMaxHeightClass?: string;
  children: ReactNode;
  footer?: ReactNode;
}

/**
 * Responsive overlay: slides up as a bottom sheet on mobile and centers as a modal on desktop.
 */
export function Sheet({
  open,
  onClose,
  title,
  headerAction,
  hideCloseButton = false,
  headerDivider = true,
  footerDivider = true,
  titleSize = "md",
  panelMaxHeightClass = "max-h-[88vh]",
  children,
  footer,
}: SheetProps) {
  useOverlayLock(open, onClose);
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-scrim md:items-center md:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={[
          "flex w-full flex-col rounded-t-[20px] bg-surface shadow-xl md:max-w-[460px] md:rounded-[20px] md:border md:border-border",
          panelMaxHeightClass,
        ].join(" ")}
      >
        <div className="flex flex-col items-center pt-2.5 md:hidden" aria-hidden="true">
          <span className="h-1 w-9 rounded-full bg-border" />
        </div>
        {title || headerAction ? (
          <div
            className={[
              "flex items-center justify-between gap-3 px-4 py-3 md:px-5",
              headerDivider ? "border-b border-border" : "pt-3.5 pb-1",
            ].join(" ")}
          >
            {title ? (
              <h2
                className={
                  titleSize === "lg"
                    ? "text-[20px] leading-[30px] font-semibold text-text"
                    : "text-[17px] leading-[26px] font-semibold text-text"
                }
              >
                {title}
              </h2>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              {headerAction}
              {!hideCloseButton ? (
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="ปิด"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full text-text-muted hover:bg-surface-muted cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
        <div className="flex-1 overflow-y-auto px-4 py-4 md:px-5">{children}</div>
        {footer ? (
          <div
            className={[
              "bg-surface px-4 py-3.5 rounded-b-[20px] md:px-5",
              footerDivider ? "border-t border-border" : "pb-6 pt-2",
            ].join(" ")}
          >
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  variant?: "danger" | "primary";
  loading?: boolean;
  secondaryAction?: ReactNode;
}

/**
 * Centered confirmation dialog on both mobile and desktop:
 * Ghost cancel on the left, primary/danger action on the right.
 */
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel,
  cancelLabel = "ยกเลิก",
  variant = "danger",
  loading = false,
  secondaryAction,
}: ConfirmDialogProps) {
  useOverlayLock(open, loading ? () => {} : onClose);
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-scrim p-4"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      aria-describedby="confirm-dialog-desc"
      onClick={(e) => {
        if (!loading && e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[380px] rounded-[20px] border border-border bg-surface p-6 shadow-xl">
        <h2
          id="confirm-dialog-title"
          className="text-[17px] leading-[26px] font-semibold text-text"
        >
          {title}
        </h2>
        <div
          id="confirm-dialog-desc"
          className="mt-2 text-[14px] leading-[22px] text-text-muted md:text-[15px] md:leading-[24px]"
        >
          {description}
        </div>
        {secondaryAction ? <div className="mt-3">{secondaryAction}</div> : null}
        <div className="mt-5 flex items-center justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={loading}>
            {cancelLabel}
          </Button>
          <Button variant={variant} size="sm" onClick={onConfirm} loading={loading}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
