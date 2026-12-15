import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { splitThaiWordsForWrap } from "./format";

export interface OgFontEntry {
  name: string;
  data: ArrayBuffer;
  weight: 400 | 500 | 600 | 700;
  style: "normal";
}

let cachedFontsPromise: Promise<OgFontEntry[]> | null = null;

function toArrayBuffer(buf: Buffer): ArrayBuffer {
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
}

export function loadOgFonts(): Promise<OgFontEntry[]> {
  if (!cachedFontsPromise) {
    const fontsDir = join(process.cwd(), "assets", "fonts");
    cachedFontsPromise = Promise.all([
      readFile(join(fontsDir, "IBMPlexSansThai-Regular.ttf")),
      readFile(join(fontsDir, "IBMPlexSansThai-Medium.ttf")),
      readFile(join(fontsDir, "IBMPlexSansThai-SemiBold.ttf")),
      readFile(join(fontsDir, "IBMPlexSansThai-Bold.ttf")),
    ]).then(([regular, medium, semiBold, bold]) => [
      { name: "IBM Plex Sans Thai", data: toArrayBuffer(regular), weight: 400, style: "normal" },
      { name: "IBM Plex Sans Thai", data: toArrayBuffer(medium), weight: 500, style: "normal" },
      { name: "IBM Plex Sans Thai", data: toArrayBuffer(semiBold), weight: 600, style: "normal" },
      { name: "IBM Plex Sans Thai", data: toArrayBuffer(bold), weight: 700, style: "normal" },
    ]);
  }
  return cachedFontsPromise;
}

export interface ListingOgCardProps {
  title: string;
  price: string;
  place: string;
  host: string;
}

/**
 * Text-only 1200x630 Open Graph card matching Figma node 49:3348.
 * Deliberately accepts only title, price, place, and host so product photos,
 * seller identity, verified badges, or contact links can never leak into link previews.
 */
export function ListingOgCard({ title, price, place, host }: ListingOgCardProps) {
  const titleWords = splitThaiWordsForWrap(title);

  return (
    <div
      style={{
        width: "1200px",
        height: "630px",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        backgroundColor: "#FFFFFF",
        fontFamily: "IBM Plex Sans Thai",
      }}
    >
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px 56px 72px",
        }}
      >
        {/* Brand row */}
        <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
          <div
            style={{
              width: "56px",
              height: "56px",
              borderRadius: "15px",
              backgroundColor: "#C2255C",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <svg
              width="31"
              height="31"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z" />
              <circle cx="7.5" cy="7.5" r="1.5" fill="#FFFFFF" stroke="none" />
            </svg>
          </div>
          <div
            style={{
              fontSize: "36px",
              fontWeight: 700,
              lineHeight: "48px",
              color: "#C2255C",
            }}
          >
            ตลาดหอ
          </div>
        </div>

        {/* Title + Price */}
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              width: "100%",
              fontSize: "56px",
              fontWeight: 600,
              lineHeight: "76px",
              color: "#1E1A1D",
              maxHeight: "152px",
              overflow: "hidden",
            }}
          >
            {titleWords.map((word, idx) => (
              <span key={idx} style={{ whiteSpace: "pre" }}>
                {word}
              </span>
            ))}
          </div>
          <div
            style={{
              fontSize: "84px",
              fontWeight: 700,
              lineHeight: "100px",
              color: "#C2255C",
            }}
          >
            {price}
          </div>
        </div>

        {/* Place + Host */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div
            style={{
              fontSize: "34px",
              fontWeight: 400,
              lineHeight: "44px",
              color: "#6E6369",
            }}
          >
            {place}
          </div>
          <div
            style={{
              fontSize: "30px",
              fontWeight: 500,
              lineHeight: "40px",
              color: "#9A8F95",
            }}
          >
            {host}
          </div>
        </div>
      </div>

      {/* Bottom brand bar */}
      <div style={{ width: "1200px", height: "16px", backgroundColor: "#C2255C" }} />
    </div>
  );
}
