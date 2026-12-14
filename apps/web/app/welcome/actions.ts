"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { isApiError, postPolicyAcks } from "@/lib/api-client";
import { getRequestClientContext, getSessionToken } from "@/lib/auth";
import { clearSessionCookies } from "@/lib/cookies";
import { sanitizeReturnTo } from "@/lib/format";

export async function acknowledgePoliciesAction(
  nextPath: string,
): Promise<{ ok: false; error: string } | never> {
  const safeNext = sanitizeReturnTo(nextPath, "/");
  const token = await getSessionToken();
  if (!token) {
    redirect(`/login?next=${encodeURIComponent(safeNext)}`);
  }

  const client = await getRequestClientContext();
  try {
    await postPolicyAcks(token, client);
  } catch (error) {
    if (isApiError(error)) {
      if (error.status === 401) {
        const store = await cookies();
        clearSessionCookies(store);
        redirect(`/login?error=UNAUTHENTICATED&next=${encodeURIComponent(safeNext)}`);
      }
      if (error.isOffline) {
        return {
          ok: false,
          error: "ระบบปิดปรับปรุงชั่วคราว ไม่สามารถบันทึกการรับทราบได้ในขณะนี้",
        };
      }
    }
    return {
      ok: false,
      error: "ไม่สามารถบันทึกการรับทราบได้ ลองใหม่อีกครั้ง",
    };
  }

  redirect(safeNext);
}
