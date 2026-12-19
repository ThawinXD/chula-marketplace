import "server-only";
import { join } from "node:path";
import { cleanSingleLine } from "@chula-marketplace/shared";
import sharp from "sharp";
import { splitThaiWordsForWrap } from "./format";

export type OgFontWeight = 400 | 500 | 600 | 700;

export interface OgTextImage {
  dataUrl: string;
  width: number;
  height: number;
}

export interface RenderOgTextOptions {
  text: string;
  fontSize: number;
  weight?: OgFontWeight;
  color: string;
  maxWidth: number;
  maxLines?: number;
}

export const OG_TEXT_CARD_TEXT = {
  title: { fontSize: 56, weight: 600 as const, color: "#1E1A1D", maxWidth: 1056, maxLines: 2 },
  place: { fontSize: 34, weight: 400 as const, color: "#6E6369", maxWidth: 740, maxLines: 1 },
} as const;

export const OG_PHOTO_CARD_TEXT = {
  title: { fontSize: 40, weight: 600 as const, color: "#1E1A1D", maxWidth: 444, maxLines: 3 },
  place: { fontSize: 26, weight: 400 as const, color: "#6E6369", maxWidth: 444, maxLines: 2 },
} as const;

const LINE_HEIGHT_FACTOR = 0.9;
const graphemeSegmenter = new Intl.Segmenter("th", { granularity: "grapheme" });

const FONT_SPECS: Record<OgFontWeight, { family: string; filePath: () => string }> = {
  400: {
    family: "IBM Plex Sans Thai",
    filePath: () => join(process.cwd(), "assets", "fonts", "IBMPlexSansThai-Regular.ttf"),
  },
  500: {
    family: "IBM Plex Sans Thai Medium",
    filePath: () => join(process.cwd(), "assets", "fonts", "IBMPlexSansThai-Medium.ttf"),
  },
  600: {
    family: "IBM Plex Sans Thai SemiBold",
    filePath: () => join(process.cwd(), "assets", "fonts", "IBMPlexSansThai-SemiBold.ttf"),
  },
  700: {
    family: "IBM Plex Sans Thai Bold",
    filePath: () => join(process.cwd(), "assets", "fonts", "IBMPlexSansThai-Bold.ttf"),
  },
};

function sanitizeText(raw: string): string {
  return cleanSingleLine(raw).replace(/[\u200B\u200C\u200D\uFEFF\uFFFE\uFFFF]/g, "");
}

function escapePangoMarkup(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

// Pango's prebuilt Thai breaker doesn't split unspaced Thai runs on word
// boundaries, so insert zero-width spaces between segmented Thai words.
function joinTokensWithWordBreaks(tokens: readonly string[]): string {
  let out = "";
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i]!;
    if (i > 0 && !/[\s\u00A0(\[{"'“‘]$/.test(tokens[i - 1]!)) {
      out += "\u200B";
    }
    out += token;
  }
  return out;
}

function maxHeightForLines(fontSize: number, maxLines: number): number {
  return Math.round((maxLines * 1.5 + 0.25) * fontSize);
}

function appendEllipsis(text: string): string {
  const trimmed = text.replace(/[\s\u00A0…]+$/u, "");
  return trimmed ? `${trimmed}…` : "…";
}

async function renderMarkup(
  textWithBreaks: string,
  options: { fontSize: number; weight: OgFontWeight; color: string; maxWidth: number },
): Promise<{ buffer: Buffer; width: number; height: number }> {
  const spec = FONT_SPECS[options.weight];
  const color = escapePangoMarkup(options.color);
  const body = escapePangoMarkup(textWithBreaks);

  const { data, info } = await sharp({
    text: {
      text: `<span foreground="${color}" line_height="${LINE_HEIGHT_FACTOR}">${body}</span>`,
      font: `${spec.family} ${options.fontSize}px`,
      fontfile: spec.filePath(),
      width: options.maxWidth,
      rgba: true,
      wrap: "word-char",
    },
  })
    .png()
    .toBuffer({ resolveWithObject: true });

  return { buffer: data, width: info.width, height: info.height };
}

function toOgTextImage(rendered: { buffer: Buffer; width: number; height: number }): OgTextImage | null {
  if (rendered.width <= 0 || rendered.height <= 0) return null;
  return {
    dataUrl: `data:image/png;base64,${rendered.buffer.toString("base64")}`,
    width: rendered.width,
    height: rendered.height,
  };
}

/**
 * Renders Thai/mixed text to a transparent PNG data URL using sharp (Pango +
 * HarfBuzz), so stacked Thai vowel and tone marks render accurately without
 * Next/Satori dropping diacritics.
 */
export async function renderOgTextImage(options: RenderOgTextOptions): Promise<OgTextImage | null> {
  const clean = sanitizeText(options.text);
  if (!clean) return null;

  const weight: OgFontWeight = options.weight ?? 400;
  const renderCfg = {
    fontSize: options.fontSize,
    weight,
    color: options.color,
    maxWidth: options.maxWidth,
  };

  const tokens = splitThaiWordsForWrap(clean);
  const initial = await renderMarkup(joinTokensWithWordBreaks(tokens), renderCfg);

  if (!options.maxLines) {
    return toOgTextImage(initial);
  }

  const maxHeight = maxHeightForLines(options.fontSize, options.maxLines);
  if (initial.height <= maxHeight) {
    return toOgTextImage(initial);
  }

  // Binary search by Thai word boundary first so clipped titles end cleanly on a word.
  let best: { buffer: Buffer; width: number; height: number } | null = null;
  let low = 1;
  let high = tokens.length - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    const candidate = appendEllipsis(joinTokensWithWordBreaks(tokens.slice(0, mid)));
    const rendered = await renderMarkup(candidate, renderCfg);
    if (rendered.height <= maxHeight) {
      best = rendered;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  if (best) {
    return toOgTextImage(best);
  }

  // Single unbreakable token wider than maxWidth: clamp at grapheme cluster boundaries.
  const graphemes = Array.from(graphemeSegmenter.segment(clean), (s) => s.segment);
  let gLow = 1;
  let gHigh = Math.max(1, graphemes.length - 1);
  while (gLow <= gHigh) {
    const mid = (gLow + gHigh) >> 1;
    const candidate = appendEllipsis(graphemes.slice(0, mid).join(""));
    const rendered = await renderMarkup(candidate, renderCfg);
    if (rendered.height <= maxHeight) {
      best = rendered;
      gLow = mid + 1;
    } else {
      gHigh = mid - 1;
    }
  }

  return toOgTextImage(best ?? initial);
}

/**
 * Renders the Thai text blocks (`title` and `place`) for an OG card variant in
 * parallel, returning null for either block if empty or if rendering fails.
 */
export async function renderOgCardTextImages(
  variant: "text" | "photo",
  fields: { title: string; place: string },
): Promise<{ titleImage: OgTextImage | null; placeImage: OgTextImage | null }> {
  const spec = variant === "photo" ? OG_PHOTO_CARD_TEXT : OG_TEXT_CARD_TEXT;
  const [titleImage, placeImage] = await Promise.all([
    renderOgTextImage({ ...spec.title, text: fields.title }).catch(() => null),
    fields.place
      ? renderOgTextImage({ ...spec.place, text: fields.place }).catch(() => null)
      : Promise.resolve(null),
  ]);
  return { titleImage, placeImage };
}
