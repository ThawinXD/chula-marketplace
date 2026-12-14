"use client";

import { Check } from "lucide-react";
import type { ReactNode } from "react";

export interface CheckboxProps {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  error?: string;
  disabled?: boolean;
}

export function Checkbox({
  id,
  checked,
  onChange,
  label,
  description,
  error,
  disabled = false,
}: CheckboxProps) {
  return (
    <div className="flex flex-col gap-1">
      <label
        htmlFor={id}
        className={[
          "flex items-start gap-3 select-none",
          disabled ? "opacity-50 cursor-not-allowed" : "cursor-pointer",
        ].join(" ")}
      >
        <span className="relative mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center">
          <input
            id={id}
            type="checkbox"
            checked={checked}
            disabled={disabled}
            onChange={(e) => onChange(e.target.checked)}
            aria-invalid={error ? true : undefined}
            className="peer sr-only"
          />
          <span
            className={[
              "flex h-5 w-5 items-center justify-center rounded-[6px] border transition-colors",
              "peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary",
              checked
                ? "border-primary bg-primary text-on-primary"
                : error
                  ? "border-danger bg-surface"
                  : "border-border bg-surface",
            ].join(" ")}
            aria-hidden="true"
          >
            {checked ? <Check className="h-3.5 w-3.5 stroke-[2.5]" /> : null}
          </span>
        </span>
        <span className="flex flex-col gap-0.5 text-[14px] leading-[22px] text-text md:text-[15px] md:leading-[24px]">
          <span>{label}</span>
          {description ? (
            <span className="text-[13px] leading-[20px] text-text-muted md:text-[15px] md:leading-[22px]">
              {description}
            </span>
          ) : null}
        </span>
      </label>
      {error ? (
        <p role="alert" className="pl-8 text-[13px] leading-[20px] text-danger md:text-[15px] md:leading-[22px]">
          {error}
        </p>
      ) : null}
    </div>
  );
}
