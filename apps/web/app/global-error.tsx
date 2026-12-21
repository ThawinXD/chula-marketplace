"use client";

import { ERROR_PAGE_TITLE, errorPageBody } from "@/lib/copy/errors";
import "./globals.css";

function errorDigestOf(error: unknown): string | null {
  if (typeof error === "object" && error !== null && "digest" in error) {
    return typeof error.digest === "string" ? error.digest : null;
  }
  return null;
}

export default function GlobalError({
  error,
  retry,
  reset,
}: {
  error: unknown;
  retry: () => void;
  reset?: () => void;
}) {
  const handleRetry = retry ?? reset;
  const digest = errorDigestOf(error);

  return (
    <html lang="th">
      <head>
        <title>{ERROR_PAGE_TITLE}</title>
      </head>
      <body className="flex min-h-dvh items-center justify-center bg-[#faf7f8] p-4 font-sans text-[#1e1a1d]">
        <div className="w-full max-w-[440px] rounded-[20px] border border-[#e7dde2] bg-white p-8 text-center">
          <h1 className="text-[20px] font-semibold">{ERROR_PAGE_TITLE}</h1>
          <p className="mt-2 text-[15px] leading-[24px] text-[#6e6369] [overflow-wrap:anywhere]">
            {errorPageBody(digest)}
          </p>
          <button
            type="button"
            onClick={() => handleRetry()}
            className="mt-6 inline-flex h-12 items-center justify-center rounded-[12px] bg-[#c2255c] px-5 text-[15px] font-semibold text-white cursor-pointer"
          >
            ลองใหม่
          </button>
        </div>
      </body>
    </html>
  );
}
