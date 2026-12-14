"use client";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="th">
      <body className="flex min-h-screen items-center justify-center bg-[#faf7f8] p-4 font-sans text-[#1e1a1d]">
        <div className="w-full max-w-[440px] rounded-[20px] border border-[#e7dde2] bg-white p-8 text-center">
          <h1 className="text-[20px] font-semibold">เกิดข้อผิดพลาดขึ้นชั่วคราว</h1>
          <p className="mt-2 text-[14px] text-[#6e6369] md:text-[15px] md:leading-[24px]">
            ไม่สามารถแสดงหน้านี้ได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง
          </p>
          {error.digest ? (
            <p className="mt-3 rounded-[8px] bg-[#f3eef1] px-3 py-1 font-mono text-[12px] text-[#6e6369] md:text-[15px] md:leading-[22px]">
              รหัสอ้างอิง: {error.digest}
            </p>
          ) : null}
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
