export type ListingDraftImageEntry =
  | { kind: "existing"; id: string }
  | { kind: "upload"; id: string };

export interface ListingDraft {
  userId: string;
  title: string;
  description: string;
  priceText: string;
  categoryId: string;
  dormBuildingId: string;
  tags: string[];
  contactLinks: {
    line: string;
    instagram: string;
    facebook: string;
  };
  uploadIds: string[];
  editImages?: ListingDraftImageEntry[];
  updatedAt: number;
}

export function sellDraftKey(): string {
  return "draft:sell";
}

export function editDraftKey(itemId: string): string {
  return `draft:edit:${itemId}`;
}

/**
 * Drafts live strictly in sessionStorage (never localStorage) so contact links
 * are not left behind on shared computers after the browser tab closes.
 */
export function loadListingDraft(key: string, currentUserId: string): ListingDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ListingDraft>;
    if (!parsed || parsed.userId !== currentUserId) {
      window.sessionStorage.removeItem(key);
      return null;
    }
    return {
      userId: parsed.userId,
      title: typeof parsed.title === "string" ? parsed.title : "",
      description: typeof parsed.description === "string" ? parsed.description : "",
      priceText: typeof parsed.priceText === "string" ? parsed.priceText : "",
      categoryId: typeof parsed.categoryId === "string" ? parsed.categoryId : "",
      dormBuildingId: typeof parsed.dormBuildingId === "string" ? parsed.dormBuildingId : "",
      tags: Array.isArray(parsed.tags) ? parsed.tags.filter((t): t is string => typeof t === "string") : [],
      contactLinks: {
        line: typeof parsed.contactLinks?.line === "string" ? parsed.contactLinks.line : "",
        instagram:
          typeof parsed.contactLinks?.instagram === "string" ? parsed.contactLinks.instagram : "",
        facebook:
          typeof parsed.contactLinks?.facebook === "string" ? parsed.contactLinks.facebook : "",
      },
      uploadIds: Array.isArray(parsed.uploadIds)
        ? parsed.uploadIds.filter((id): id is string => typeof id === "string")
        : [],
      editImages: Array.isArray(parsed.editImages)
        ? parsed.editImages.filter(
            (entry): entry is ListingDraftImageEntry =>
              Boolean(entry) &&
              typeof entry === "object" &&
              (entry.kind === "existing" || entry.kind === "upload") &&
              typeof entry.id === "string",
          )
        : undefined,
      updatedAt: typeof parsed.updatedAt === "number" ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function saveListingDraft(key: string, draft: ListingDraft): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(key, JSON.stringify(draft));
  } catch {
    // Ignore quota or storage restriction errors
  }
}

export function clearListingDraft(key: string): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // Ignore
  }
}

/** Clears every listing draft stored in this tab (used on logout and account erasure). */
export function clearAllListingDrafts(): void {
  if (typeof window === "undefined") return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.sessionStorage.length; i += 1) {
      const key = window.sessionStorage.key(i);
      if (key?.startsWith("draft:")) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      window.sessionStorage.removeItem(key);
    }
  } catch {
    // Ignore
  }
}
