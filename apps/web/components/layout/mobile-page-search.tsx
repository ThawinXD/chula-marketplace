"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SearchSuggestionsList, useSearchSuggestions } from "./search-suggestions";

/**
 * Mobile search field under the site header, for system pages (not found, error) that have no
 * search bar of their own. The desktop header has its own, so this is hidden from md up. A plain
 * GET form, so typed searches work without JavaScript and from an error boundary; with JavaScript
 * it also offers search suggestions.
 */
export function MobilePageSearch() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const suggestions = useSearchSuggestions({
    query,
    onQueryChange: setQuery,
    // Same destination as submitting the form with this text.
    onPickQuery: (text) => router.push(`/search?${new URLSearchParams({ q: text })}`),
  });

  return (
    <form
      action="/search"
      method="get"
      role="search"
      className="border-b border-border bg-surface px-4 pt-1 pb-3 md:hidden"
    >
      <div className="relative">
        <div className="flex h-11 items-center gap-2 rounded-[12px] bg-surface-muted px-3.5">
          <Search className="h-5 w-5 shrink-0 text-text-subtle" aria-hidden="true" />
          <input
            {...suggestions.inputProps}
            name="q"
            type="search"
            required
            value={query}
            placeholder="ค้นหา เช่น พัดลม ตู้เย็น หนังสือ"
            aria-label="ค้นหาประกาศ"
            className="h-full w-full bg-transparent text-[15px] leading-[24px] text-text placeholder:text-text-subtle focus:outline-none"
          />
        </div>
        <SearchSuggestionsList combo={suggestions} />
      </div>
    </form>
  );
}
