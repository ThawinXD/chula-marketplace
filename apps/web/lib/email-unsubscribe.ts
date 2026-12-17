import { EmailUnsubscribeRequestSchema, type EmailUnsubscribeRequest } from "@chula-marketplace/shared";

/** Page that emails link to; the List-Unsubscribe header points at /api/email/unsubscribe instead. */
export const UNSUBSCRIBE_PAGE_PATH = "/email/unsubscribe";

function first(value: string | string[] | null | undefined): string | undefined {
  if (value === null) return undefined;
  return Array.isArray(value) ? value[0] : value;
}

/**
 * The `u` (user ID), `c` (category) and `t` (signed token) parameters of an unsubscribe link,
 * or null when any is missing or malformed.
 */
export function parseUnsubscribeParams(
  raw: Record<string, string | string[] | undefined> | URLSearchParams,
): EmailUnsubscribeRequest | null {
  const get = (key: string) => (raw instanceof URLSearchParams ? first(raw.get(key)) : first(raw[key]));
  const parsed = EmailUnsubscribeRequestSchema.safeParse({
    userId: get("u"),
    category: get("c"),
    token: get("t"),
  });
  return parsed.success ? parsed.data : null;
}
