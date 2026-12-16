"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode, type RefObject } from "react";
import { Button } from "./button";

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(", ");

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => !el.hasAttribute("disabled") && el.getAttribute("aria-hidden") !== "true",
  );
}

/**
 * Modal behaviour shared by the dialogs and the photo viewer: locks page scroll, focuses the
 * panel's first focusable element, closes on Escape (when dismissible), keeps Tab inside the
 * panel, and returns focus to whatever had it before.
 */
export function useOverlayLock(
  open: boolean,
  dismissible: boolean,
  onClose: () => void,
  panelRef: RefObject<HTMLDivElement | null>,
) {
  const onCloseRef = useRef(onClose);
  const dismissibleRef = useRef(dismissible);

  useEffect(() => {
    onCloseRef.current = onClose;
    dismissibleRef.current = dismissible;
  });

  useEffect(() => {
    if (!open) return;
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const panel = panelRef.current;
    if (panel && !panel.contains(document.activeElement)) {
      const focusables = getFocusableElements(panel);
      (focusables[0] ?? panel).focus({ preventScroll: true });
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (dismissibleRef.current) {
          e.stopPropagation();
          onCloseRef.current();
        }
        return;
      }

      if (e.key === "Tab" && panelRef.current) {
        const focusables = getFocusableElements(panelRef.current);
        if (focusables.length === 0) {
          e.preventDefault();
          panelRef.current.focus({ preventScroll: true });
          return;
        }
        const first = focusables[0]!;
        const last = focusables[focusables.length - 1]!;
        const active = document.activeElement;
        if (e.shiftKey) {
          if (active === first || !panelRef.current.contains(active)) {
            e.preventDefault();
            last.focus();
          }
        } else if (active === last || !panelRef.current.contains(active)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
      if (previouslyFocused && previouslyFocused.isConnected) {
        previouslyFocused.focus({ preventScroll: true });
      }
    };
  }, [open, panelRef]);
}

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  /** A line under the title, read as the dialog's description. */
  subtitle?: string;
  titleSize?: "md" | "lg";
  children: ReactNode;
  dismissible?: boolean;
  maxWidthClass?: string;
  paddingClass?: string;
}

export function Dialog({
  open,
  onClose,
  title,
  subtitle,
  titleSize = "md",
  children,
  dismissible = true,
  maxWidthClass = "max-w-[440px]",
  paddingClass = "p-6",
}: DialogProps) {
  const titleId = useId();
  const subtitleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  useOverlayLock(open, dismissible, onClose, panelRef);
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-scrim p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={title ? titleId : undefined}
      aria-describedby={title && subtitle ? subtitleId : undefined}
      onClick={(e) => {
        if (dismissible && e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className={[
          "relative w-full rounded-[20px] bg-surface shadow-xl border border-border max-h-[90dvh] overflow-y-auto focus:outline-none",
          paddingClass,
          maxWidthClass,
        ].join(" ")}
      >
        {title ? (
          <div
            className={[
              "mb-4 flex justify-between gap-3",
              subtitle ? "items-start" : "items-center",
            ].join(" ")}
          >
            <div className="min-w-0">
              <h2
                id={titleId}
                className={
                  titleSize === "lg"
                    ? "text-[20px] leading-[30px] font-semibold text-text"
                    : "text-[17px] leading-[26px] font-semibold text-text"
                }
              >
                {title}
              </h2>
              {subtitle ? (
                <p
                  id={subtitleId}
                  className="text-[13px] leading-[20px] text-text-muted md:text-[15px] md:leading-[22px]"
                >
                  {subtitle}
                </p>
              ) : null}
            </div>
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
  panelMaxHeightClass = "max-h-[88dvh]",
  children,
  footer,
}: SheetProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  useOverlayLock(open, true, onClose, panelRef);
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-scrim md:items-center md:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={title ? titleId : undefined}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className={[
          "flex w-full flex-col rounded-t-[20px] bg-surface shadow-xl focus:outline-none md:max-w-[460px] md:rounded-[20px] md:border md:border-border",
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
                id={titleId}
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
        <div
          className={[
            "flex-1 overflow-y-auto px-4 pt-4 md:px-5 md:py-4",
            footer ? "pb-4" : "pb-[max(1rem,env(safe-area-inset-bottom))]",
          ].join(" ")}
        >
          {children}
        </div>
        {footer ? (
          <div
            className={[
              "bg-surface px-4 pt-3.5 rounded-b-[20px] md:px-5",
              footerDivider
                ? "border-t border-border pb-[max(0.875rem,env(safe-area-inset-bottom))] md:pb-3.5"
                : "pt-2 pb-[max(1.5rem,env(safe-area-inset-bottom))] md:pb-6",
            ].join(" ")}
          >
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export type ConfirmDialogIconTone = "success" | "danger" | "warning" | "primary";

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
  /** An icon shown in a soft circle above the title. */
  icon?: ReactNode;
  iconTone?: ConfirmDialogIconTone;
  /**
   * "default": title, text and buttons in a row on both sizes.
   * "featured": on mobile everything is centred and the buttons stack at full width (the action,
   * then a text-style cancel); on desktop it is left-aligned with outlined cancel and the action
   * on the right.
   */
  layout?: "default" | "featured";
}

const ICON_TONE_CLASSES: Record<ConfirmDialogIconTone, string> = {
  success: "bg-success-soft text-success",
  danger: "bg-danger-soft text-danger",
  warning: "bg-warning-soft text-warning",
  primary: "bg-primary-soft text-primary",
};

/**
 * Centered confirmation dialog on both mobile and desktop. By default: outlined cancel on the
 * left, primary/danger action on the right, both full size. See `layout` for the featured style.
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
  icon,
  iconTone = "primary",
  layout = "default",
}: ConfirmDialogProps) {
  const titleId = useId();
  const descId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  useOverlayLock(open, !loading, onClose, panelRef);
  if (!open) return null;

  const featured = layout === "featured";

  return (
    <div
      className={[
        "fixed inset-0 z-50 flex items-center justify-center bg-scrim",
        featured ? "p-6 md:p-4" : "p-4",
      ].join(" ")}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={descId}
      onClick={(e) => {
        if (!loading && e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        className={
          featured
            ? "w-full max-w-[460px] rounded-[20px] border border-border bg-surface px-5 py-6 text-center shadow-xl focus:outline-none md:p-7 md:text-left"
            : "w-full max-w-[460px] rounded-[20px] border border-border bg-surface p-6 shadow-xl focus:outline-none"
        }
      >
        {icon ? (
          <div
            aria-hidden="true"
            className={[
              "flex items-center justify-center rounded-full",
              featured ? "mx-auto mb-3 h-14 w-14 md:mx-0 md:mb-4 md:h-12 md:w-12" : "mb-4 h-12 w-12",
              ICON_TONE_CLASSES[iconTone],
            ].join(" ")}
          >
            {icon}
          </div>
        ) : null}
        <h2
          id={titleId}
          className={
            featured
              ? "text-[20px] leading-[30px] font-semibold text-text"
              : "text-[17px] leading-[26px] font-semibold text-text"
          }
        >
          {title}
        </h2>
        <div
          id={descId}
          className={
            featured
              ? "mt-3 text-[15px] leading-[24px] text-text-muted md:mt-4"
              : "mt-2 text-[14px] leading-[22px] text-text-muted md:text-[15px] md:leading-[24px]"
          }
        >
          {description}
        </div>
        {secondaryAction ? <div className="mt-3">{secondaryAction}</div> : null}
        {featured ? (
          <div className="mt-7 flex flex-col gap-3 md:mt-6 md:flex-row-reverse md:justify-start md:gap-2.5">
            <Button
              variant={variant}
              fullWidth
              className="md:w-auto"
              onClick={onConfirm}
              loading={loading}
            >
              {confirmLabel}
            </Button>
            <Button
              variant="ghost"
              fullWidth
              className="md:w-auto md:border md:border-border md:bg-surface md:text-text md:hover:bg-surface-muted"
              onClick={onClose}
              disabled={loading}
            >
              {cancelLabel}
            </Button>
          </div>
        ) : (
          <div className="mt-5 flex items-center justify-end gap-3">
            <Button variant="secondary" onClick={onClose} disabled={loading}>
              {cancelLabel}
            </Button>
            <Button variant={variant} onClick={onConfirm} loading={loading}>
              {confirmLabel}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
