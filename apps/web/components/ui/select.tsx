"use client";

import { Check, ChevronDown, ChevronUp } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Sheet } from "./dialog";

export interface SelectOption {
  value: string;
  label: string;
  description?: string;
  disabled?: boolean;
}

export interface SelectProps {
  id?: string;
  label?: string;
  requiredMark?: boolean;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly SelectOption[];
  error?: string;
  helperText?: string;
  disabled?: boolean;
  sheetTitle?: string;
  /** Small line under the mobile sheet's title, e.g. "ไม่บังคับ". */
  sheetSubtitle?: string;
  /**
   * Mobile sheet drawn as a plain list: a large title with no divider, and full-width rows
   * where only the selected row is tinted. The desktop menu is unchanged.
   */
  flatSheet?: boolean;
}

/**
 * Single-value dropdown following the responsive spec:
 * - Mobile (< md): opens a bottom sheet with >=48px touch rows.
 * - Desktop (>= md): opens an inline popover menu below the field with keyboard navigation.
 */
export function Select({
  id,
  label,
  requiredMark = false,
  placeholder,
  value,
  onChange,
  options,
  error,
  helperText,
  disabled = false,
  sheetTitle,
  sheetSubtitle,
  flatSheet = false,
}: SelectProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const listboxId = `${fieldId}-listbox`;
  const [open, setOpen] = useState(false);
  const [openUpward, setOpenUpward] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (!open || isMobile) return;
    const onPointerDown = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, isMobile]);

  useEffect(() => {
    if (!open || isMobile || activeIndex < 0) return;
    document.getElementById(`${listboxId}-opt-${activeIndex}`)?.scrollIntoView?.({
      block: "nearest",
    });
  }, [open, isMobile, activeIndex, listboxId]);

  const selectedOption = options.find((opt) => opt.value === value) ?? null;

  function openMenu() {
    if (disabled) return;
    if (!open && !isMobile && triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      setOpenUpward(spaceBelow < 328 && rect.top > spaceBelow);
    }
    const currentIdx = options.findIndex((o) => o.value === value && !o.disabled);
    setActiveIndex(currentIdx >= 0 ? currentIdx : options.findIndex((o) => !o.disabled));
    setOpen((prev) => !prev);
  }

  function handleSelect(opt: SelectOption) {
    if (opt.disabled) return;
    onChange(opt.value);
    setOpen(false);
    triggerRef.current?.focus();
  }

  function moveActive(delta: number) {
    if (options.length === 0) return;
    let next = activeIndex;
    for (let i = 0; i < options.length; i += 1) {
      next = (next + delta + options.length) % options.length;
      if (!options[next]?.disabled) {
        setActiveIndex(next);
        return;
      }
    }
  }

  function handleTriggerKeyDown(e: React.KeyboardEvent<HTMLButtonElement>) {
    if (disabled) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        openMenu();
      } else {
        moveActive(e.key === "ArrowDown" ? 1 : -1);
      }
    } else if (e.key === "Home" && open) {
      e.preventDefault();
      setActiveIndex(options.findIndex((o) => !o.disabled));
    } else if (e.key === "End" && open) {
      e.preventDefault();
      for (let i = options.length - 1; i >= 0; i -= 1) {
        if (!options[i]?.disabled) {
          setActiveIndex(i);
          break;
        }
      }
    } else if ((e.key === "Enter" || e.key === " ") && open && activeIndex >= 0) {
      e.preventDefault();
      const target = options[activeIndex];
      if (target) handleSelect(target);
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const needle = e.key.toLowerCase();
      const start = activeIndex >= 0 ? activeIndex + 1 : 0;
      const ordered = [...options.slice(start), ...options.slice(0, start)];
      const match = ordered.find(
        (o) => !o.disabled && o.label.trim().toLowerCase().startsWith(needle),
      );
      if (match) {
        e.preventDefault();
        const nextIdx = options.indexOf(match);
        setActiveIndex(nextIdx);
        if (!open) setOpen(true);
      }
    }
  }

  const renderOptionRows = (flat: boolean) => (
    <ul id={listboxId} role="listbox" className={flat ? "-mx-4 flex flex-col" : "flex flex-col py-1"}>
      {options.map((opt, idx) => {
        const isSelected = opt.value === value;
        const isActive = idx === activeIndex;
        return (
          <li
            key={opt.value}
            id={`${listboxId}-opt-${idx}`}
            role="option"
            aria-selected={isSelected}
          >
            <button
              type="button"
              disabled={opt.disabled}
              onMouseEnter={() => setActiveIndex(idx)}
              onClick={() => handleSelect(opt)}
              className={[
                flat
                  ? "flex min-h-[48px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors"
                  : "flex min-h-[48px] w-full items-center justify-between gap-3 rounded-[10px] px-3.5 py-2.5 text-left transition-colors",
                opt.disabled
                  ? "text-text-subtle cursor-not-allowed opacity-55"
                  : isSelected
                    ? "bg-primary-soft text-primary cursor-pointer"
                    : isActive
                      ? "bg-surface-muted text-text cursor-pointer"
                      : "text-text hover:bg-surface-muted cursor-pointer",
              ].join(" ")}
            >
              <span className="flex flex-col">
                <span
                  className={[
                    "text-[15px]",
                    flat ? "leading-[24px]" : "leading-[22px]",
                    !flat || isSelected ? "font-medium" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {opt.label}
                </span>
                {opt.description ? (
                  <span className="text-[12px] leading-[18px] text-text-muted md:text-[15px] md:leading-[22px]">
                    {opt.description}
                  </span>
                ) : null}
              </span>
              {isSelected ? <Check className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" /> : null}
            </button>
          </li>
        );
      })}
    </ul>
  );

  return (
    <div ref={wrapperRef} className="relative flex flex-col gap-1.5">
      {label ? (
        <label htmlFor={fieldId} className="text-[13px] leading-[18px] font-medium text-text md:text-[15px] md:leading-[22px]">
          {label}
          {requiredMark ? <span className="ml-0.5 text-danger">*</span> : null}
        </label>
      ) : null}

      <button
        ref={triggerRef}
        id={fieldId}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-activedescendant={open && !isMobile && activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined}
        aria-invalid={error ? true : undefined}
        disabled={disabled}
        onClick={openMenu}
        onKeyDown={handleTriggerKeyDown}
        className={[
          "flex h-12 w-full items-center justify-between gap-2 rounded-[12px] border bg-surface px-3.5 text-left text-[15px] leading-[24px] transition-colors",
          "focus-visible:outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/15",
          open ? "border-primary ring-2 ring-primary/15" : error ? "border-danger" : "border-border",
          disabled ? "bg-surface-muted opacity-65 cursor-not-allowed" : "cursor-pointer",
        ].join(" ")}
      >
        <span className={selectedOption ? "text-text truncate" : "text-text-subtle truncate"}>
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        {open ? (
          <ChevronUp className="h-5 w-5 shrink-0 text-text-muted" aria-hidden="true" />
        ) : (
          <ChevronDown className="h-5 w-5 shrink-0 text-text-muted" aria-hidden="true" />
        )}
      </button>

      {error ? (
        <p role="alert" className="text-[13px] leading-[20px] text-danger md:text-[15px] md:leading-[22px]">
          {error}
        </p>
      ) : helperText ? (
        <p className="text-[12px] leading-[18px] text-text-muted md:text-[15px] md:leading-[22px]">
          {helperText}
        </p>
      ) : null}

      {open && !isMobile ? (
        <div
          className={[
            "absolute left-0 right-0 z-40 max-h-[320px] overflow-y-auto rounded-[14px] border border-border bg-surface p-1.5 shadow-lg",
            openUpward ? "bottom-[calc(100%+6px)]" : "top-[calc(100%+6px)]",
          ].join(" ")}
        >
          {renderOptionRows(false)}
        </div>
      ) : null}

      {isMobile ? (
        <Sheet
          open={open}
          onClose={() => setOpen(false)}
          title={sheetTitle ?? label ?? placeholder}
          panelMaxHeightClass="max-h-[70dvh]"
          titleSize={flatSheet ? "lg" : "md"}
          headerDivider={!flatSheet}
        >
          {sheetSubtitle ? (
            <p
              className={[
                "text-[12px] leading-[18px] text-text-muted",
                flatSheet ? "-mt-4 mb-2" : "mb-2",
              ].join(" ")}
            >
              {sheetSubtitle}
            </p>
          ) : null}
          {renderOptionRows(flatSheet)}
        </Sheet>
      ) : null}
    </div>
  );
}
