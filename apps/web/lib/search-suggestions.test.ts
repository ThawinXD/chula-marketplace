import { LIMITS, type Lookup } from "@chula-marketplace/shared";
import { describe, expect, it } from "vitest";
import {
  LOOKUP_RANK,
  buildWebSuggestions,
  matchSuggestions,
  splitLabelOnMatch,
  suggestionLabel,
  type WebSuggestion,
} from "./search-suggestions";

function word(text: string, rank: number, kind: "word" | "tag" = "word"): WebSuggestion {
  return { text, kind, rank };
}

function labels(list: WebSuggestion[]): string[] {
  return list.map(suggestionLabel);
}

const lookup = (slug: string, nameTh: string, shortNameTh: string): Lookup => ({
  id: 1,
  slug,
  nameTh,
  shortNameTh,
  nameEn: slug,
});

describe("matchSuggestions", () => {
  it("returns nothing for empty or blank input", () => {
    const list = [word("พัดลม", 3)];
    expect(matchSuggestions(list, "")).toEqual([]);
    expect(matchSuggestions(list, "   ")).toEqual([]);
  });

  it("ranks prefix matches, then later-word matches, then substring matches", () => {
    const list = [
      word("ขาตั้ง iphone", 9), // substring only ("phone" inside "iphone")
      word("case phone", 2), // a later word starts with the input
      word("phone stand", 5), // prefix
      word("phone", 3), // prefix
    ];
    expect(labels(matchSuggestions(list, "phone"))).toEqual([
      "phone stand",
      "phone",
      "case phone",
      "ขาตั้ง iphone",
    ]);
  });

  it("orders equal-rank prefix matches by shorter text first", () => {
    const list = [word("ตู้เย็นมินิ", 4), word("ตู้เย็น", 4), word("ตู้", 4)];
    expect(labels(matchSuggestions(list, "ตู้"))).toEqual(["ตู้", "ตู้เย็น", "ตู้เย็นมินิ"]);
  });

  it("puts higher-ranked prefix matches first", () => {
    const list = [word("ตู้", 2), word("ตู้เสื้อผ้า", 7), word("ตู้เย็น", 12)];
    expect(labels(matchSuggestions(list, "ตู้"))).toEqual(["ตู้เย็น", "ตู้เสื้อผ้า", "ตู้"]);
  });

  it("matches case-insensitively", () => {
    expect(labels(matchSuggestions([word("iphone", 3)], "IPh"))).toEqual(["iphone"]);
  });

  it("compares NFC forms, so Thai marks typed in another order still match", () => {
    // "ปู่" typed as consonant + tone mark + vowel mark; NFC reorders the marks.
    const typed = "ปู่";
    const stored = "ปู่นอน".normalize("NFC");
    expect(labels(matchSuggestions([word(stored, 2)], typed))).toEqual([stored]);
    // A partly typed syllable ("น้" before the vowel of "น้ำ") still matches.
    expect(labels(matchSuggestions([word("น้ำแข็ง", 2)], "น้"))).toEqual(["น้ำแข็ง"]);
    // Latin with a combining accent matches the precomposed form.
    expect(labels(matchSuggestions([word("café", 2)], "café"))).toEqual(["café"]);
  });

  it("de-duplicates rows that show the same text, keeping the best one", () => {
    const list: WebSuggestion[] = [
      word("หนังสือ", 3, "tag"),
      word("หนังสือ", 5, "word"),
      { text: "หนังสือ", label: "หนังสือและอุปกรณ์การเรียน", kind: "category", href: "/c/books", rank: LOOKUP_RANK },
      { text: "หนังสือและอุปกรณ์การเรียน", label: "หนังสือและอุปกรณ์การเรียน", kind: "category", href: "/c/books", rank: LOOKUP_RANK },
    ];
    const out = matchSuggestions(list, "หนัง");
    expect(labels(out)).toEqual(["หนังสือและอุปกรณ์การเรียน", "หนังสือ"]);
    expect(out[1]!.kind).toBe("word");
  });

  it(`returns at most ${LIMITS.searchSuggestionsShown} rows by default`, () => {
    const list = Array.from({ length: 20 }, (_, i) => word(`ab${i}`, 20 - i));
    const out = matchSuggestions(list, "ab");
    expect(out).toHaveLength(LIMITS.searchSuggestionsShown);
    expect(out[0]!.text).toBe("ab0");
    expect(matchSuggestions(list, "ab", 3)).toHaveLength(3);
  });

  it("drops non-matching rows", () => {
    expect(matchSuggestions([word("พัดลม", 3), word("โต๊ะ", 2)], "โต")).toHaveLength(1);
  });
});

describe("buildWebSuggestions", () => {
  it("adds categories and dorms by both names, showing the full name, and skips 'other'", () => {
    const out = buildWebSuggestions(
      [
        { text: "พัดลม", kind: "word", sellers: 4 },
        { text: "IKEA", kind: "tag", sellers: 2 },
      ],
      {
        categories: [
          lookup("books", "หนังสือและอุปกรณ์การเรียน", "หนังสือ"),
          lookup("shoes", "รองเท้า", "รองเท้า"),
          lookup("other", "อื่น ๆ", "อื่น ๆ"),
        ],
        dormBuildings: [lookup("champi", "ตึกจำปี", "จำปี")],
      },
    );
    expect(out).toEqual([
      { text: "หนังสือและอุปกรณ์การเรียน", label: "หนังสือและอุปกรณ์การเรียน", kind: "category", href: "/c/books", rank: LOOKUP_RANK },
      { text: "หนังสือ", label: "หนังสือและอุปกรณ์การเรียน", kind: "category", href: "/c/books", rank: LOOKUP_RANK },
      { text: "รองเท้า", label: "รองเท้า", kind: "category", href: "/c/shoes", rank: LOOKUP_RANK },
      { text: "ตึกจำปี", label: "ตึกจำปี", kind: "dorm", href: "/browse?dorm=champi", rank: LOOKUP_RANK },
      { text: "จำปี", label: "ตึกจำปี", kind: "dorm", href: "/browse?dorm=champi", rank: LOOKUP_RANK },
      { text: "พัดลม", kind: "word", rank: 4 },
      { text: "ikea", kind: "tag", rank: 2 },
    ]);
    // Typing the short name finds the dorm, shown by its full name.
    expect(labels(matchSuggestions(out, "จำ"))).toEqual(["ตึกจำปี"]);
  });

  it("ignores malformed API entries", () => {
    const out = buildWebSuggestions(
      [null, { text: 3, kind: "word", sellers: 2 }, { text: "x", kind: "user", sellers: 2 }, { text: "  ", kind: "word", sellers: 2 }],
      { categories: [], dormBuildings: [] },
    );
    expect(out).toEqual([]);
  });
});

describe("splitLabelOnMatch", () => {
  it("splits around the typed text", () => {
    expect(splitLabelOnMatch("ตู้เย็น", "ตู้")).toEqual({ before: "", match: "ตู้", after: "เย็น" });
    expect(splitLabelOnMatch("Phone Stand", "stand")).toEqual({ before: "Phone ", match: "Stand", after: "" });
  });

  it("snaps match boundaries to whole Thai grapheme clusters so tone marks and vowels stay attached", () => {
    expect(splitLabelOnMatch("ตู้เย็น", "ตู")).toEqual({ before: "", match: "ตู้", after: "เย็น" });
    expect(splitLabelOnMatch("น้ำแข็ง", "น")).toEqual({ before: "", match: "น้ำ", after: "แข็ง" });
  });

  it("returns null when the label does not contain the typed text", () => {
    expect(splitLabelOnMatch("ตึกจำปี", "หอ")).toBeNull();
  });
});
