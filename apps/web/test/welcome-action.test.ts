import { beforeEach, describe, expect, it, vi } from "vitest";

const { redirect, postPolicyAcks } = vi.hoisted(() => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`redirect:${url}`);
  }),
  postPolicyAcks: vi.fn(),
}));

vi.mock("next/navigation", () => ({ redirect }));
vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("@/lib/api-client", () => ({ postPolicyAcks, isApiError: () => false }));
vi.mock("@/lib/auth", () => ({
  getSessionToken: async () => "token",
  getRequestClientContext: async () => ({}),
}));
vi.mock("@/lib/cookies", () => ({ clearSessionCookies: vi.fn() }));

import { acknowledgePoliciesAction } from "@/app/welcome/actions";

describe("acknowledgePoliciesAction", () => {
  beforeEach(() => {
    postPolicyAcks.mockReset();
  });

  it("sends a new user to the intro, which keeps the page they came from", async () => {
    await expect(acknowledgePoliciesAction("/items/abc?x=1", true)).rejects.toThrow(
      "redirect:/welcome/intro?next=%2Fitems%2Fabc%3Fx%3D1",
    );
  });

  it("sends everyone else straight back", async () => {
    await expect(acknowledgePoliciesAction("/items/abc", false)).rejects.toThrow("redirect:/items/abc");
  });

  it("doesn't show the intro when the acknowledgement wasn't saved", async () => {
    postPolicyAcks.mockRejectedValue(new Error("down"));
    expect(await acknowledgePoliciesAction("/", true)).toMatchObject({ ok: false });
  });
});
