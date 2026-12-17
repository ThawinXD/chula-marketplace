"use client";

import { ERROR_PAGE_TITLE, errorPageBody } from "@/lib/copy/errors";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="th">
      <body className="flex min-h-dvh items-center justify-center bg-[#faf7f8] p-4 font-sans text-[#1e1a1d]">
        <div className="w-full max-w-[440px] rounded-[20px] border border-[#e7dde2] bg-white p-8 text-center">
          <h1 className="text-[20px] font-semibold">{ERROR_PAGE_TITLE}</h1>
          <p className="mt-2 text-[15px] leading-[24px] text-[#6e6369] [overflow-wrap:anywhere]">
            {errorPageBody(error.digest)}
          </p>
          <button
            type="button"
            onClick={() => reset()}
            className="mt-6 inline-flex h-12 items-center justify-center rounded-[12px] bg-[#c2255c] px-5 text-[15px] font-semibold text-white cursor-pointer"
          >
            ลองใหม่
          </button>
        </div>
      </body>
    </html>
  );
}
