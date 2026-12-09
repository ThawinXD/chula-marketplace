/**
 * Quotes a string for a Meilisearch filter expression. Numbers in filters come from
 * validated integers and slugs are mapped to IDs, so tag names are the only strings that need this.
 */
export function quoteFilterValue(value: string): string {
  return `"${value.replace(/["\\]/g, '\\$&')}"`;
}
