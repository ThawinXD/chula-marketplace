"use client";

import { clearHeaderProfile } from "@/lib/header-profile";

interface RouterLike {
  push: (href: string) => void;
}

/**
 * Handles expired admin sessions and unaccepted policy gates returned by admin Server Actions.
 * Returns true when a navigation was initiated so callers can skip setting local error copy.
 */
export function handleAdminAuthFailure(
  router: RouterLike,
  code: string,
  returnPath: string,
): boolean {
  if (code === "UNAUTHENTICATED") {
    clearHeaderProfile();
    router.push(`/login?error=UNAUTHENTICATED&next=${encodeURIComponent(returnPath)}`);
    return true;
  }
  if (code === "POLICY_ACK_REQUIRED") {
    router.push(`/welcome?next=${encodeURIComponent(returnPath)}`);
    return true;
  }
  return false;
}
