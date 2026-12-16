const BASE_DISPLAY_CLASSES = new Set([
  "hidden",
  "block",
  "inline-block",
  "inline",
  "flex",
  "inline-flex",
  "table",
  "inline-table",
  "table-caption",
  "table-cell",
  "table-column",
  "table-column-group",
  "table-footer-group",
  "table-header-group",
  "table-row-group",
  "table-row",
  "flow-root",
  "grid",
  "inline-grid",
  "contents",
  "list-item",
]);

/**
 * Returns `defaultDisplay` unless `className` already sets an unprefixed CSS `display` utility
 * (such as `hidden` in `"hidden md:inline-flex"`), preventing Tailwind v4 stylesheet utility
 * order (e.g. `.inline-flex` after `.hidden`) from overriding responsive hiding.
 */
export function resolveDefaultDisplayClass(defaultDisplay: string, className = ""): string {
  for (const token of className.split(/\s+/)) {
    if (!token || token.includes(":")) continue;
    const normalized = token.replace(/^!/, "").replace(/!$/, "");
    if (BASE_DISPLAY_CLASSES.has(normalized)) {
      return "";
    }
  }
  return defaultDisplay;
}
