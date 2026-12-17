"use server";

import { EmailUnsubscribeRequestSchema } from "@chula-marketplace/shared";
import { isApiError, postEmailUnsubscribe } from "@/lib/api-client";
import { getRequestClientContext } from "@/lib/auth";
import { accountErrorCopy } from "@/lib/copy/errors";

export type UnsubscribeState =
  | { status: "idle" }
  | { status: "done" }
  | { status: "invalid" }
  | { status: "forbidden" }
  | { status: "error"; message: string };

/**
 * Runs only when the person presses the button: opening the link (which mail scanners prefetch)
 * never unsubscribes. No session: the API checks the signed token from the email.
 */
export async function unsubscribeAction(
  _prev: UnsubscribeState,
  formData: FormData,
): Promise<UnsubscribeState> {
  const parsed = EmailUnsubscribeRequestSchema.safeParse({
    userId: formData.get("u"),
    category: formData.get("c"),
    token: formData.get("t"),
  });
  if (!parsed.success) {
    return { status: "invalid" };
  }

  try {
    await postEmailUnsubscribe(parsed.data, await getRequestClientContext());
    return { status: "done" };
  } catch (error) {
    if (isApiError(error)) {
      if (error.status === 403) return { status: "forbidden" };
      if (error.status === 400) return { status: "invalid" };
      return {
        status: "error",
        message: accountErrorCopy(error.isOffline || error.status >= 500 ? "OFFLINE" : error.code),
      };
    }
    return { status: "error", message: accountErrorCopy("OFFLINE") };
  }
}
