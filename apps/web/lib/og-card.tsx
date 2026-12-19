import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ReactNode } from "react";
import { splitThaiWordsForWrap } from "./format";
import type { OgTextImage } from "./og-text";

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

function OgBrandMark({ iconSize, textSize }: { iconSize: number; textSize: number }) {
  const glyph = Math.round(iconSize * 0.55);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: `${Math.round(iconSize * 0.29)}px` }}>
      <div
        style={{
          width: `${iconSize}px`,
          height: `${iconSize}px`,
          borderRadius: `${Math.round(iconSize * 0.27)}px`,
          backgroundColor: "#C2255C",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <svg
          width={glyph}
          height={glyph}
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
          fontSize: `${textSize}px`,
          fontWeight: 700,
          lineHeight: `${Math.round(textSize * 1.33)}px`,
          color: "#C2255C",
        }}
      >
        ตลาดหอ
      </div>
    </div>
  );
}

function OgRenderedText({ image }: { image: OgTextImage }) {
  return (
    /* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- rendered by ImageResponse, not the browser */
    <img
      src={image.dataUrl}
      width={image.width}
      height={image.height}
      style={{
        width: `${image.width}px`,
        height: `${image.height}px`,
        alignSelf: "flex-start",
      }}
    />
  );
}

function OgTextSlot({
  image,
  fallback,
}: {
  image?: OgTextImage | null;
  fallback: ReactNode;
}) {
  return image ? <OgRenderedText image={image} /> : <>{fallback}</>;
}

export interface ListingOgCardProps {
  title: string;
  price: string;
  place: string;
  host: string;
  /** Pre-shaped PNG of `title` (rendered with sharp so stacked Thai diacritics don't drop). */
  titleImage?: OgTextImage | null;
  /** Pre-shaped PNG of `place` (rendered with sharp for stacked Thai marks and word wrapping). */
  placeImage?: OgTextImage | null;
}

/**
 * Text-only 1200x630 Open Graph card matching Figma node 49:3348. Used when the
 * photo card is switched off or the cover photo can't be loaded.
 * Deliberately accepts only title, price, place, and host so seller identity,
 * verified badges, or contact links can never leak into link previews.
 */
export function ListingOgCard({
  title,
  price,
  place,
  host,
  titleImage,
  placeImage,
}: ListingOgCardProps) {
  const titleWords = titleImage ? [] : splitThaiWordsForWrap(title);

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
        <OgBrandMark iconSize={56} textSize={36} />

        {/* Title + Price */}
        <div style={{ display: "flex", flexDirection: "column", gap: titleImage ? "20px" : "12px" }}>
          <OgTextSlot
            image={titleImage}
            fallback={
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
            }
          />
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
          <OgTextSlot
            image={placeImage}
            fallback={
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
            }
          />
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

/** Size of the cover photo area on the photo card; the photo is cropped to it before drawing. */
export const OG_PHOTO_AREA = { width: 640, height: 614 } as const;

export interface ListingOgPhotoCardProps extends ListingOgCardProps {
  /** Cover photo as a JPEG/PNG data URL already cropped to OG_PHOTO_AREA. */
  photoDataUrl: string;
}

/**
 * 1200x630 Open Graph card with the listing's cover photo on the left and the
 * title, price, category and dorm on the right. Text keeps clear of the edges
 * so the card still reads when apps crop it to ~1.91:1 or show it small.
 * Like the text card, it never takes seller identity or contact links.
 */
export function ListingOgPhotoCard({
  title,
  price,
  place,
  host,
  photoDataUrl,
  titleImage,
  placeImage,
}: ListingOgPhotoCardProps) {
  const titleWords = titleImage ? [] : splitThaiWordsForWrap(title);

  return (
    <div
      style={{
        width: "1200px",
        height: "630px",
        display: "flex",
        flexDirection: "column",
        backgroundColor: "#FFFFFF",
        fontFamily: "IBM Plex Sans Thai",
      }}
    >
      <div style={{ display: "flex", width: "1200px", height: `${OG_PHOTO_AREA.height}px` }}>
        {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- rendered by ImageResponse, not the browser */}
        <img
          src={photoDataUrl}
          width={OG_PHOTO_AREA.width}
          height={OG_PHOTO_AREA.height}
          style={{
            width: `${OG_PHOTO_AREA.width}px`,
            height: `${OG_PHOTO_AREA.height}px`,
            objectFit: "cover",
          }}
        />

        <div
          style={{
            width: `${1200 - OG_PHOTO_AREA.width}px`,
            height: `${OG_PHOTO_AREA.height}px`,
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            padding: "52px 64px 44px 52px",
          }}
        >
          <OgBrandMark iconSize={48} textSize={30} />

          <div style={{ display: "flex", flexDirection: "column", gap: titleImage ? "18px" : "10px" }}>
            <OgTextSlot
              image={titleImage}
              fallback={
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    width: "100%",
                    fontSize: "40px",
                    fontWeight: 600,
                    lineHeight: "54px",
                    color: "#1E1A1D",
                    maxHeight: "162px",
                    overflow: "hidden",
                  }}
                >
                  {titleWords.map((word, idx) => (
                    <span key={idx} style={{ whiteSpace: "pre" }}>
                      {word}
                    </span>
                  ))}
                </div>
              }
            />
            <div
              style={{
                fontSize: "68px",
                fontWeight: 700,
                lineHeight: "84px",
                color: "#C2255C",
              }}
            >
              {price}
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: placeImage ? "8px" : "4px" }}>
            <OgTextSlot
              image={placeImage}
              fallback={
                place ? (
                  <div
                    style={{
                      fontSize: "26px",
                      fontWeight: 400,
                      lineHeight: "36px",
                      color: "#6E6369",
                      maxHeight: "72px",
                      overflow: "hidden",
                    }}
                  >
                    {place}
                  </div>
                ) : null
              }
            />
            <div
              style={{
                fontSize: "22px",
                fontWeight: 500,
                lineHeight: "30px",
                color: "#9A8F95",
              }}
            >
              {host}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom brand bar */}
      <div style={{ width: "1200px", height: "16px", backgroundColor: "#C2255C" }} />
    </div>
  );
}
