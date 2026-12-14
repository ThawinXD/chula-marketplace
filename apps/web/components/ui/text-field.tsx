import { forwardRef, type InputHTMLAttributes, type TextareaHTMLAttributes } from "react";

export interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  requiredMark?: boolean;
  helperText?: string;
  error?: string;
  counter?: string;
  prefixText?: string;
  suffixText?: string;
}

export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(function TextField(
  {
    id,
    label,
    requiredMark = false,
    helperText,
    error,
    counter,
    prefixText,
    suffixText,
    className = "",
    disabled,
    ...props
  },
  ref,
) {
  const errorId = id && error ? `${id}-error` : undefined;
  const helperId = id && helperText ? `${id}-helper` : undefined;

  return (
    <div className="flex flex-col gap-1.5">
      {label ? (
        <div className="flex items-baseline justify-between gap-2">
          <label
            htmlFor={id}
            className="text-[13px] leading-[18px] font-medium text-text md:text-[15px] md:leading-[22px]"
          >
            {label}
            {requiredMark ? <span className="ml-0.5 text-danger">*</span> : null}
          </label>
          {counter ? (
            <span className="text-[12px] leading-[18px] text-text-subtle md:text-[15px] md:leading-[22px]">
              {counter}
            </span>
          ) : null}
        </div>
      ) : null}
      <div
        className={[
          "flex h-12 items-center rounded-[12px] border bg-surface px-3.5 transition-colors",
          "focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15",
          error ? "border-danger" : "border-border",
          disabled ? "bg-surface-muted opacity-65" : "",
        ].join(" ")}
      >
        {prefixText ? (
          <span className="mr-2 text-[15px] text-text-muted select-none">{prefixText}</span>
        ) : null}
        <input
          ref={ref}
          id={id}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={[errorId, helperId].filter(Boolean).join(" ") || undefined}
          className={[
            "h-full w-full bg-transparent text-[15px] leading-[24px] text-text placeholder:text-text-subtle focus:outline-none disabled:cursor-not-allowed",
            className,
          ]
            .filter(Boolean)
            .join(" ")}
          {...props}
        />
        {suffixText ? (
          <span className="ml-2 text-[13px] text-text-muted select-none md:text-[15px]">{suffixText}</span>
        ) : null}
      </div>
      {error ? (
        <p id={errorId} role="alert" className="text-[13px] leading-[20px] text-danger md:text-[15px] md:leading-[22px]">
          {error}
        </p>
      ) : helperText ? (
        <p id={helperId} className="text-[12px] leading-[18px] text-text-muted md:text-[15px] md:leading-[22px]">
          {helperText}
        </p>
      ) : null}
    </div>
  );
});

export interface TextareaFieldProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  requiredMark?: boolean;
  helperText?: string;
  error?: string;
  counter?: string;
}

export const TextareaField = forwardRef<HTMLTextAreaElement, TextareaFieldProps>(
  function TextareaField(
    {
      id,
      label,
      requiredMark = false,
      helperText,
      error,
      counter,
      className = "",
      disabled,
      rows = 4,
      ...props
    },
    ref,
  ) {
    const errorId = id && error ? `${id}-error` : undefined;
    const helperId = id && helperText ? `${id}-helper` : undefined;

    return (
      <div className="flex flex-col gap-1.5">
        {label ? (
          <div className="flex items-baseline justify-between gap-2">
            <label
              htmlFor={id}
              className="text-[13px] leading-[18px] font-medium text-text md:text-[15px] md:leading-[22px]"
            >
              {label}
              {requiredMark ? <span className="ml-0.5 text-danger">*</span> : null}
            </label>
            {counter ? (
              <span className="text-[12px] leading-[18px] text-text-subtle md:text-[15px] md:leading-[22px]">
                {counter}
              </span>
            ) : null}
          </div>
        ) : null}
        <textarea
          ref={ref}
          id={id}
          rows={rows}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={[errorId, helperId].filter(Boolean).join(" ") || undefined}
          className={[
            "w-full rounded-[12px] border bg-surface px-3.5 py-3 text-[15px] leading-[24px] text-text placeholder:text-text-subtle transition-colors",
            "focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15",
            "disabled:bg-surface-muted disabled:opacity-65 disabled:cursor-not-allowed",
            error ? "border-danger" : "border-border",
            className,
          ]
            .filter(Boolean)
            .join(" ")}
          {...props}
        />
        {error ? (
          <p id={errorId} role="alert" className="text-[13px] leading-[20px] text-danger md:text-[15px] md:leading-[22px]">
            {error}
          </p>
        ) : helperText ? (
          <p id={helperId} className="text-[12px] leading-[18px] text-text-muted md:text-[15px] md:leading-[22px]">
            {helperText}
          </p>
        ) : null}
      </div>
    );
  },
);
