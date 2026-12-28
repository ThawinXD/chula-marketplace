import { LIMITS, RUNTIME_LIMIT_DEFAULTS, type MeResponse, type MetaResponse } from "@chula-marketplace/shared";

export function meFixture(overrides: Partial<MeResponse> = {}): MeResponse {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    role: "USER",
    email: "nat@student.chula.ac.th",
    displayName: "ณัฐ สมใจ",
    profile: {
      publicName: "ณัฐ ส.",
      customName: "ณัฐ",
      avatarUrl: null,
      defaultDormBuildingId: null,
      defaultContactLinks: null,
      isChulaVerified: true,
    },
    quota: { live: 3, max: 5 },
    dataExport: { left: 3, max: 3, retryAfterSec: null },
    emailPreferences: { expiryReminders: true, moderationNotices: true },
    notificationEmail: { address: null, pending: null },
    unreadNotifications: 0,
    needsPolicyAck: false,
    ackedPolicyVersions: { tos: "2026-12-28", privacy: "2026-12-28" },
    ...overrides,
  };
}

export function metaFixture(): MetaResponse {
  return {
    categories: [],
    dormBuildings: [
      { id: 1, slug: "champa", nameTh: "ตึกจำปา", shortNameTh: "จำปา", nameEn: "Champa" },
    ],
    predefinedTags: [],
    limits: { ...LIMITS, ...RUNTIME_LIMIT_DEFAULTS },
    policyVersions: { tos: "2026-12-28", privacy: "2026-12-28" },
  };
}

/** jsdom has no matchMedia: answer min-width queries with `desktop`, max-width ones with the opposite. */
export function setViewport(desktop: boolean) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: (query: string) => ({
      matches: query.includes("min-width") ? desktop : !desktop,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}
