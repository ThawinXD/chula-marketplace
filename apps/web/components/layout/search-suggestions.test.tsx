import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WebSuggestion } from "@/lib/search-suggestions";
import { resetSearchSuggestionsForTests } from "@/lib/search-suggestions-client";

const nav = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: vi.fn() }),
}));

import { SearchSuggestionsList, useSearchSuggestions } from "./search-suggestions";
import { MobilePageSearch } from "./mobile-page-search";

const SUGGESTIONS: WebSuggestion[] = [
  { text: "ตู้เย็น", kind: "word", rank: 12 },
  { text: "ตู้เสื้อผ้า", kind: "word", rank: 5 },
  { text: "ตู้", kind: "tag", rank: 3 },
  { text: "หนังสือ", label: "หนังสือและอุปกรณ์การเรียน", kind: "category", href: "/c/books", rank: 1_000_000 },
  { text: "จำปี", label: "ตึกจำปี", kind: "dorm", href: "/browse?dorm=champi", rank: 1_000_000 },
];

function mockFetch(list: WebSuggestion[] = SUGGESTIONS) {
  const fn = vi.fn(
    async () =>
      new Response(JSON.stringify({ suggestions: list }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
  );
  globalThis.fetch = fn as unknown as typeof fetch;
  return fn;
}

/** A search box wired like the real ones: picking a word runs `onSearch`. */
function Box({ onSearch, label = "ค้นหาประกาศ" }: { onSearch: (q: string) => void; label?: string }) {
  const [query, setQuery] = useState("");
  const combo = useSearchSuggestions({ query, onQueryChange: setQuery, onPickQuery: onSearch });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSearch(query);
      }}
      className="relative"
    >
      <input {...combo.inputProps} type="search" value={query} aria-label={label} />
      <SearchSuggestionsList combo={combo} />
    </form>
  );
}

describe("search suggestions combobox", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    resetSearchSuggestionsForTests();
    nav.push.mockReset();
  });

  afterEach(() => {
    cleanup();
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("fetches the list once, lazily on first focus, and shares it between boxes", async () => {
    const fetchSpy = mockFetch();
    const user = userEvent.setup();
    render(
      <>
        <Box onSearch={vi.fn()} label="กล่องหนึ่ง" />
        <Box onSearch={vi.fn()} label="กล่องสอง" />
      </>,
    );
    expect(fetchSpy).not.toHaveBeenCalled();

    const first = screen.getByRole("combobox", { name: "กล่องหนึ่ง" });
    await user.click(first);
    await user.type(first, "ตู้");
    await user.tab();
    const second = screen.getByRole("combobox", { name: "กล่องสอง" });
    await user.click(second);
    await user.type(second, "ตู้");

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledWith("/api/search-suggestions", expect.anything());
    expect(screen.getAllByRole("option")).toHaveLength(3);
  });

  it("opens on typing, moves with the arrows, and Enter runs the highlighted word's search", async () => {
    mockFetch();
    const onSearch = vi.fn();
    const user = userEvent.setup();
    render(<Box onSearch={onSearch} />);

    const input = screen.getByRole("combobox");
    expect(input.getAttribute("aria-expanded")).toBe("false");
    await user.click(input);
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalled());
    await user.type(input, "ตู้");

    const listbox = screen.getByRole("listbox");
    expect(input.getAttribute("aria-expanded")).toBe("true");
    expect(input.getAttribute("aria-controls")).toBe(listbox.id);
    expect(input.getAttribute("aria-autocomplete")).toBe("list");
    const options = screen.getAllByRole("option");
    expect(options.map((o) => o.textContent)).toEqual(["ตู้เย็น", "ตู้เสื้อผ้า", "ตู้"]);
    expect(input.getAttribute("aria-activedescendant")).toBeNull();

    await user.keyboard("{ArrowDown}{ArrowDown}");
    expect(input.getAttribute("aria-activedescendant")).toBe(options[1]!.id);
    expect(options[1]!.getAttribute("aria-selected")).toBe("true");
    await user.keyboard("{ArrowUp}");
    expect(input.getAttribute("aria-activedescendant")).toBe(options[0]!.id);

    await user.keyboard("{Enter}");
    expect(onSearch).toHaveBeenCalledTimes(1);
    expect(onSearch).toHaveBeenCalledWith("ตู้เย็น");
    expect((input as HTMLInputElement).value).toBe("ตู้เย็น");
    expect(input.getAttribute("aria-expanded")).toBe("false");
  });

  it("Enter with nothing highlighted submits the typed text as before", async () => {
    mockFetch();
    const onSearch = vi.fn();
    const user = userEvent.setup();
    render(<Box onSearch={onSearch} />);
    const input = screen.getByRole("combobox");
    await user.click(input);
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalled());
    await user.type(input, "ตู้{Enter}");
    expect(onSearch).toHaveBeenCalledWith("ตู้");
    expect(input.getAttribute("aria-expanded")).toBe("false");
  });

  it("Escape closes without clearing the text, and typing opens it again", async () => {
    mockFetch();
    const user = userEvent.setup();
    render(<Box onSearch={vi.fn()} />);
    const input = screen.getByRole("combobox") as HTMLInputElement;
    await user.click(input);
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalled());
    await user.type(input, "ตู้");
    expect(input.getAttribute("aria-expanded")).toBe("true");

    await user.keyboard("{Escape}");
    expect(input.getAttribute("aria-expanded")).toBe("false");
    expect(input.value).toBe("ตู้");
    expect(screen.getByRole("listbox", { hidden: true }).hidden).toBe(true);

    await user.type(input, "เ");
    expect(input.getAttribute("aria-expanded")).toBe("true");
  });

  it("picking a category or dorm with the mouse goes to its page", async () => {
    mockFetch();
    const onSearch = vi.fn();
    const user = userEvent.setup();
    render(<Box onSearch={onSearch} />);
    const input = screen.getByRole("combobox") as HTMLInputElement;
    await user.click(input);
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalled());

    await user.type(input, "หนัง");
    await user.click(screen.getByRole("option", { name: /หนังสือและอุปกรณ์การเรียน/ }));
    expect(nav.push).toHaveBeenCalledWith("/c/books");
    expect(onSearch).not.toHaveBeenCalled();
    expect(input.value).toBe("");

    await user.click(input);
    await user.type(input, "จำ");
    await user.click(screen.getByRole("option", { name: /ตึกจำปี/ }));
    expect(nav.push).toHaveBeenLastCalledWith("/browse?dorm=champi");
  });

  it("closes when the box loses focus", async () => {
    mockFetch();
    const user = userEvent.setup();
    render(<Box onSearch={vi.fn()} />);
    const input = screen.getByRole("combobox");
    await user.click(input);
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalled());
    await user.type(input, "ตู้");
    expect(input.getAttribute("aria-expanded")).toBe("true");
    act(() => {
      input.blur();
    });
    expect(input.getAttribute("aria-expanded")).toBe("false");
  });

  it("keeps working without suggestions when the fetch fails", async () => {
    globalThis.fetch = vi.fn(async () => new Response("", { status: 503 })) as unknown as typeof fetch;
    const onSearch = vi.fn();
    const user = userEvent.setup();
    render(<Box onSearch={onSearch} />);
    const input = screen.getByRole("combobox");
    await user.click(input);
    await user.type(input, "ตู้{Enter}");
    expect(input.getAttribute("aria-expanded")).toBe("false");
    expect(onSearch).toHaveBeenCalledWith("ตู้");
  });
});

describe("MobilePageSearch", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    resetSearchSuggestionsForTests();
    nav.push.mockReset();
  });

  afterEach(() => {
    cleanup();
    globalThis.fetch = originalFetch;
  });

  it("stays a plain GET form and searches /search for a picked word", async () => {
    mockFetch();
    const user = userEvent.setup();
    render(<MobilePageSearch />);
    const input = screen.getByRole("combobox", { name: "ค้นหาประกาศ" }) as HTMLInputElement;
    expect(input.name).toBe("q");
    expect(input.form?.getAttribute("action")).toBe("/search");

    fireEvent.focus(input);
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalledTimes(1));
    await user.type(input, "ตู้");
    await user.keyboard("{ArrowDown}{Enter}");
    expect(nav.push).toHaveBeenCalledWith(
      `/search?${new URLSearchParams({ q: "ตู้เย็น" })}`,
    );
  });
});
