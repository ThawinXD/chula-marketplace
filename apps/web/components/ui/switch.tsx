"use client";

import type { ReactNode } from "react";

export interface SwitchProps {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
  disabled?: boolean;
}

/** An on/off setting row: the label and description on the left, the switch on the right. */
export function Switch({ id, checked, onChange, label, description, disabled = false }: SwitchProps) {
  const labelId = `${id}-label`;
  const descriptionId = description ? `${id}-description` : undefined;

  return (
    <div className="flex items-start justify-between gap-4">
      <div className="flex min-w-0 flex-col gap-0.5">
        <label
          id={labelId}
          htmlFor={id}
          className={[
            "text-[14px] leading-[22px] text-text md:text-[15px] md:leading-[24px]",
            disabled ? "cursor-not-allowed" : "cursor-pointer",
          ].join(" ")}
        >
          {label}
        </label>
        {description ? (
          <p
            id={descriptionId}
            className="text-[13px] leading-[20px] text-text-muted md:text-[15px] md:leading-[22px]"
          >
            {description}
          </p>
        ) : null}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={labelId}
        aria-describedby={descriptionId}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={[
          "relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors",
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
          checked ? "bg-primary" : "bg-text-subtle",
          disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer",
        ].join(" ")}
      >
        <span
          aria-hidden="true"
          className={[
            "inline-block h-5 w-5 rounded-full bg-surface shadow-sm transition-transform",
            checked ? "translate-x-[22px]" : "translate-x-0.5",
          ].join(" ")}
        />
      </button>
    </div>
  );
}
