"use client";

import { LayoutGrid, MapPin, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ChangeEvent,
  type FocusEvent,
  type KeyboardEvent,
  type Ref,
} from "react";
import {
  matchSuggestions,
  splitLabelOnMatch,
  suggestionLabel,
  type WebSuggestion,
} from "@/lib/search-suggestions";
import {
  getSearchSuggestionsSnapshot,
  getServerSearchSuggestionsSnapshot,
  loadSearchSuggestions,
  subscribeSearchSuggestions,
} from "@/lib/search-suggestions-client";

export interface UseSearchSuggestionsOptions {
  /** The box's current text. */
  query: string;
  /** Updates the box's text (typing, picking a word, clearing after a category/dorm pick). */
  onQueryChange: (value: string) => void;
  /** Runs the box's usual search for a picked word or tag, exactly as if it had been typed. */
  onPickQuery: (text: string) => void;
  disabled?: boolean;
}

export interface SearchSuggestionsCombobox {
  inputProps: {
    ref: Ref<HTMLInputElement>;
    role: "combobox";
    "aria-expanded": boolean;
    "aria-controls": string;
    "aria-autocomplete": "list";
    "aria-activedescendant": string | undefined;
    autoComplete: "off";
    onChange: (e: ChangeEvent<HTMLInputElement>) => void;
    onFocus: () => void;
    onBlur: (e: FocusEvent<HTMLInputElement>) => void;
    onKeyDown: (e: KeyboardEvent<HTMLInputElement>) => void;
  };
  listboxId: string;
  matches: WebSuggestion[];
  expanded: boolean;
  activeIndex: number;
  query: string;
  optionId: (index: number) => string;
  setActiveIndex: (index: number) => void;
  pick: (item: WebSuggestion) => void;
  close: () => void;
}

/**
 * ARIA 1.2 combobox behaviour for a search box: suggestions from the shared, lazily loaded list,
 * keyboard navigation, and picking. Spread `inputProps` on the input and render
 * `SearchSuggestionsList` inside a `relative` wrapper around the box.
 */
export function useSearchSuggestions({
  query,
  onQueryChange,
  onPickQuery,
  disabled = false,
}: UseSearchSuggestionsOptions): SearchSuggestionsCombobox {
  const router = useRouter();
  const listboxId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const all = useSyncExternalStore(
    subscribeSearchSuggestions,
    getSearchSuggestionsSnapshot,
    getServerSearchSuggestionsSnapshot,
  );
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const matches = useMemo(
    () => (open && !disabled ? matchSuggestions(all, query) : []),
    [open, disabled, all, query],
  );
  const expanded = matches.length > 0;
  const active = expanded && activeIndex < matches.length ? activeIndex : -1;
  const optionId = (index: number) => `${listboxId}-opt-${index}`;

  function close() {
    setOpen(false);
    setActiveIndex(-1);
  }

  // Back/forward navigation changes the route without blurring the box.
  useEffect(() => {
    if (!open) return;
    const onPopState = () => {
      setOpen(false);
      setActiveIndex(-1);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [open]);

  useEffect(() => {
    if (active < 0) return;
    document.getElementById(`${listboxId}-opt-${active}`)?.scrollIntoView?.({ block: "nearest" });
  }, [active, listboxId]);

  function pick(item: WebSuggestion) {
    close();
    inputRef.current?.blur();
    if (item.href) {
      onQueryChange("");
      router.push(item.href);
      return;
    }
    const text = suggestionLabel(item);
    onQueryChange(text);
    onPickQuery(text);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing) return;
    switch (e.key) {
      case "ArrowDown": {
        if (disabled) return;
        e.preventDefault();
        if (!expanded) {
          setOpen(true);
          setActiveIndex(0);
          return;
        }
        setActiveIndex(active + 1 >= matches.length ? -1 : active + 1);
        return;
      }
      case "ArrowUp": {
        if (!expanded) return;
        e.preventDefault();
        setActiveIndex(active - 1 < -1 ? matches.length - 1 : active - 1);
        return;
      }
      case "Enter": {
        if (expanded && active >= 0) {
          e.preventDefault();
          pick(matches[active]!);
          return;
        }
        // No highlighted row: the form submits the typed text as before.
        close();
        return;
      }
      case "Escape": {
        if (expanded) {
          // Keep the typed text (a search input would clear itself on Escape).
          e.preventDefault();
          close();
        }
        return;
      }
      case "Tab":
        close();
        return;
      default:
        return;
    }
  }

  return {
    inputProps: {
      ref: inputRef,
      role: "combobox",
      "aria-expanded": expanded,
      "aria-controls": listboxId,
      "aria-autocomplete": "list",
      "aria-activedescendant": active >= 0 ? optionId(active) : undefined,
      autoComplete: "off",
      onChange: (e) => {
        onQueryChange(e.target.value);
        setOpen(true);
        setActiveIndex(-1);
      },
      onFocus: () => {
        void loadSearchSuggestions();
      },
      onBlur: () => close(),
      onKeyDown,
    },
    listboxId,
    matches,
    expanded,
    activeIndex: active,
    query,
    optionId,
    setActiveIndex,
    pick,
    close,
  };
}

const KIND_HINT: Partial<Record<WebSuggestion["kind"], string>> = {
  category: "หมวดหมู่",
  dorm: "หอพัก",
};

function KindIcon({ kind }: { kind: WebSuggestion["kind"] }) {
  const className = "h-4 w-4 shrink-0 text-text-subtle";
  if (kind === "category") return <LayoutGrid className={className} aria-hidden="true" />;
  if (kind === "dorm") return <MapPin className={className} aria-hidden="true" />;
  return <Search className={className} aria-hidden="true" />;
}

function SuggestionLabel({ label, query }: { label: string; query: string }) {
  const parts = splitLabelOnMatch(label, query);
  if (!parts) return <span className="min-w-0 flex-1 truncate">{label}</span>;
  return (
    <span className="min-w-0 flex-1 truncate">
      {parts.before ? <span className="font-semibold">{parts.before}</span> : null}
      <span>{parts.match}</span>
      {parts.after ? <span className="font-semibold">{parts.after}</span> : null}
    </span>
  );
}

/**
 * The suggestion panel under a search box. Place it inside a `relative` element that wraps the
 * box: it spans that element's width.
 */
export function SearchSuggestionsList({ combo }: { combo: SearchSuggestionsCombobox }) {
  const { expanded, matches, activeIndex, listboxId, optionId, setActiveIndex, pick, query } =
    combo;
  return (
    <ul
      id={listboxId}
      role="listbox"
      aria-label="คำค้นหาแนะนำ"
      hidden={!expanded}
      // Keep focus in the input, so picking with the mouse or a tap doesn't blur (and close) first.
      onMouseDown={(e) => e.preventDefault()}
      className="absolute inset-x-0 top-[calc(100%+6px)] z-40 max-h-[60dvh] overflow-y-auto rounded-[12px] border border-border bg-surface py-[7px] shadow-[0_8px_24px_rgba(0,0,0,0.14)]"
    >
      {expanded
        ? matches.map((item, index) => {
            const label = suggestionLabel(item);
            const hint = KIND_HINT[item.kind];
            const selected = index === activeIndex;
            return (
              <li
                key={`${item.kind}:${label}`}
                id={optionId(index)}
                role="option"
                aria-selected={selected}
                onMouseMove={() => {
                  if (!selected) setActiveIndex(index);
                }}
                onClick={() => pick(item)}
                className={[
                  "flex h-11 cursor-pointer items-center gap-3 px-4 text-[15px] leading-[22px] text-text md:h-10",
                  selected ? "bg-surface-muted" : "",
                ].join(" ")}
              >
                <KindIcon kind={item.kind} />
                <SuggestionLabel label={label} query={query} />
                {hint ? (
                  <span className="shrink-0 text-[13px] leading-[18px] text-text-subtle md:text-[15px] md:leading-[22px]">
                    {hint}
                  </span>
                ) : null}
              </li>
            );
          })
        : null}
    </ul>
  );
}
