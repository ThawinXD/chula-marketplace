"use client";

import {
  cleanMultiline,
  cleanSingleLine,
  codePointLength,
  LIMITS,
  normalizeContactLinks,
  normalizeTag,
  type MetaResponse,
  type Profile,
  type Quota,
  type SellerItem,
} from "@chula-marketplace/shared";
import {
  AlertTriangle,
  Check,
  ChevronRight,
  Clock,
  Info,
  Lock,
  RefreshCw,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { editListingAction } from "@/app/items/[id]/edit/actions";
import { discardUploadAction, publishListingAction } from "@/app/sell/actions";
import { AppBar } from "@/components/layout/app-bar";
import { useSiteStatus } from "@/components/layout/status-provider";
import { ItemCard } from "@/components/listings/item-card";
import { ShareButton } from "@/components/listings/share-button";
import { Button, buttonClasses } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, Sheet } from "@/components/ui/dialog";
import { GoogleSignInButton } from "@/components/ui/google-sign-in-button";
import { Select, type SelectOption } from "@/components/ui/select";
import { TextareaField, TextField } from "@/components/ui/text-field";
import { useToast } from "@/components/ui/toast";
import {
  PHOTO_UPLOAD_COPY,
  SELL_FIELD_COPY,
  SELL_FORM_COPY,
  sellBannerErrorCopy,
} from "@/lib/copy/errors";
import {
  clearListingDraft,
  editDraftKey,
  loadListingDraft,
  saveListingDraft,
  sellDraftKey,
  type ListingDraft,
  type ListingDraftImageEntry,
} from "@/lib/draft-storage";
import { clearHeaderProfile } from "@/lib/header-profile";
import { formatRelativeThaiTime, formatThaiShortDate, formatTimeUntilThai } from "@/lib/format";
import { ignoreActionRejection, isNextControlFlowError } from "@/lib/safe-action";
import { invalidateSearchSuggestions } from "@/lib/search-suggestions-client";
import { AfterPublishSteps } from "./after-publish-steps";
import { LimitReachedCard } from "./limit-reached-card";
import { ListingPreviewCard, type PreviewPhoto } from "./listing-preview-card";
import { PhotoUploader, type PhotoTile } from "./photo-uploader";

/** Set on /sell while the "published" panel shows; see CreateListingForm. */
export const PUBLISHED_PARAM = "published";

export interface ListingFormProps {
  mode: "create" | "edit";
  userId: string;
  meta: MetaResponse;
  profile: Profile;
  initialQuota: Quota;
  existingItem?: SellerItem;
  /** Whether the seller gets the "your listing expired" email, for the panel after publishing. */
  expiryEmailOn?: boolean;
  /** Server time when the page rendered, for "หมดอายุใน N วัน" without a hydration mismatch. */
  nowIso?: string;
}

type FieldErrorMap = Partial<
  Record<
    | "images"
    | "title"
    | "priceThb"
    | "categoryId"
    | "dormBuildingId"
    | "description"
    | "tags"
    | "contactLinks"
    | "line"
    | "instagram"
    | "facebook"
    | "contactVisibilityAck",
    string
  >
>;

const emptySubscribe = () => () => {};

export function ListingForm(props: ListingFormProps) {
  const hydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const draftKey =
    props.mode === "edit" && props.existingItem
      ? editDraftKey(props.existingItem.id)
      : sellDraftKey();
  const initialDraft = hydrated ? loadListingDraft(draftKey, props.userId) : null;

  return (
    <ListingFormInner
      key={initialDraft ? "draft" : "base"}
      {...props}
      hydrated={hydrated}
      draftKey={draftKey}
      initialDraft={initialDraft}
    />
  );
}

function ListingFormInner({
  mode,
  userId,
  meta,
  profile,
  initialQuota,
  existingItem,
  expiryEmailOn = true,
  nowIso,
  hydrated,
  draftKey,
  initialDraft,
}: ListingFormProps & { hydrated: boolean; draftKey: string; initialDraft: ListingDraft | null }) {
  const router = useRouter();
  const { showToast } = useToast();
  const { isOffline } = useSiteStatus();

  const savedContacts = profile.defaultContactLinks;
  const hasSavedContacts = Boolean(
    savedContacts?.line || savedContacts?.instagram || savedContacts?.facebook,
  );

  // Photos per listing come from the server's settings. An edit may keep the photos a listing
  // already has after the settings change, as the API allows, but not move further outside them.
  const serverPhotoLimits = meta.limits.imagesPerListing;
  const existingPhotoCount = mode === "edit" && existingItem ? existingItem.images.length : null;
  const photoLimits =
    existingPhotoCount === null
      ? serverPhotoLimits
      : {
          min: Math.min(serverPhotoLimits.min, existingPhotoCount),
          max: Math.max(serverPhotoLimits.max, existingPhotoCount),
        };

  // Initial form state (hydrating from sessionStorage draft on client mount without effect setState)
  const [tiles, setTiles] = useState<PhotoTile[]>(() => {
    if (mode === "edit" && existingItem) {
      if (initialDraft?.editImages) {
        const existingById = new Map(existingItem.images.map((img) => [img.id, img]));
        return initialDraft.editImages.flatMap<PhotoTile>((entry) => {
          if (entry.kind === "existing") {
            const img = existingById.get(entry.id);
            return img
              ? [{ kind: "existing", localId: img.id, imageId: img.id, baseUrl: img.baseUrl }]
              : [];
          }
          return [
            {
              kind: "upload",
              localId: entry.id,
              previewUrl: null,
              status: "done",
              progress: 100,
              uploadId: entry.id,
            },
          ];
        });
      }
      const existingTiles: PhotoTile[] = existingItem.images.map((img) => ({
        kind: "existing",
        localId: img.id,
        imageId: img.id,
        baseUrl: img.baseUrl,
      }));
      if (initialDraft && initialDraft.uploadIds.length > 0) {
        const uploadedTiles: PhotoTile[] = initialDraft.uploadIds.map((uploadId) => ({
          kind: "upload",
          localId: uploadId,
          previewUrl: null,
          status: "done",
          progress: 100,
          uploadId,
        }));
        return [...existingTiles, ...uploadedTiles];
      }
      return existingTiles;
    }
    if (mode === "create" && initialDraft && initialDraft.uploadIds.length > 0) {
      return initialDraft.uploadIds.map((uploadId) => ({
        kind: "upload",
        localId: uploadId,
        previewUrl: null,
        status: "done",
        progress: 100,
        uploadId,
      }));
    }
    return [];
  });
  const [title, setTitle] = useState(
    initialDraft !== null ? initialDraft.title : existingItem?.title ?? "",
  );
  const [priceText, setPriceText] = useState(
    initialDraft !== null
      ? initialDraft.priceText
      : existingItem
        ? String(existingItem.priceThb)
        : "",
  );
  const [categoryId, setCategoryId] = useState(
    initialDraft !== null
      ? initialDraft.categoryId
      : existingItem
        ? String(existingItem.categoryId)
        : "",
  );
  const [dormBuildingId, setDormBuildingId] = useState(
    initialDraft !== null
      ? initialDraft.dormBuildingId
      : existingItem?.dormBuildingId
        ? String(existingItem.dormBuildingId)
        : mode === "create" && profile.defaultDormBuildingId
          ? String(profile.defaultDormBuildingId)
          : "",
  );
  const [description, setDescription] = useState(
    initialDraft !== null ? initialDraft.description : existingItem?.description ?? "",
  );
  const [tags, setTags] = useState<string[]>(
    initialDraft !== null ? initialDraft.tags : existingItem?.tags ?? [],
  );
  const [customTag, setCustomTag] = useState("");

  const [line, setLine] = useState(
    initialDraft !== null
      ? initialDraft.contactLinks.line
      : existingItem?.contactLinks?.line ?? (mode === "create" ? savedContacts?.line ?? "" : ""),
  );
  const [instagram, setInstagram] = useState(
    initialDraft !== null
      ? initialDraft.contactLinks.instagram
      : existingItem?.contactLinks?.instagram ??
          (mode === "create" ? savedContacts?.instagram ?? "" : ""),
  );
  const [facebook, setFacebook] = useState(
    initialDraft !== null
      ? initialDraft.contactLinks.facebook
      : existingItem?.contactLinks?.facebook ??
          (mode === "create" ? savedContacts?.facebook ?? "" : ""),
  );

  // Opt-in saved contacts checkbox: ALWAYS unticked on open
  const [saveContactsAsDefault, setSaveContactsAsDefault] = useState(false);
  const [contactVisibilityAck, setContactVisibilityAck] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<FieldErrorMap>({});
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [stateConflict, setStateConflict] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [publishedItem, setPublishedItem] = useState<SellerItem | null>(null);
  const [publishedNowIso, setPublishedNowIso] = useState<string | null>(null);
  const [limitReachedQuota, setLimitReachedQuota] = useState<Quota | null>(
    mode === "create" && initialQuota.live >= initialQuota.max ? initialQuota : null,
  );
  const [sessionExpiredOpen, setSessionExpiredOpen] = useState(false);

  // Persist draft to sessionStorage while editing (cleared on publish/cancel)
  useEffect(() => {
    if (!hydrated || publishedItem) return;
    const uploadedIds = tiles
      .filter(
        (t): t is Extract<PhotoTile, { kind: "upload" }> =>
          t.kind === "upload" && t.status === "done" && Boolean(t.uploadId),
      )
      .map((t) => t.uploadId as string);

    const editImages =
      mode === "edit"
        ? tiles.flatMap<ListingDraftImageEntry>((t) => {
            if (t.kind === "existing") return [{ kind: "existing", id: t.imageId }];
            if (t.kind === "upload" && t.status === "done" && t.uploadId) {
              return [{ kind: "upload", id: t.uploadId }];
            }
            return [];
          })
        : undefined;

    if (mode === "edit" && existingItem) {
      const baseDormId = existingItem.dormBuildingId ? String(existingItem.dormBuildingId) : "";
      const imagesChanged =
        (editImages?.length ?? 0) !== existingItem.images.length ||
        Boolean(
          editImages?.some(
            (entry, index) =>
              entry.kind !== "existing" || entry.id !== existingItem.images[index]?.id,
          ),
        );
      const tagsChanged =
        tags.length !== existingItem.tags.length ||
        tags.some((t, index) => t !== existingItem.tags[index]);
      const hasEditChanges =
        imagesChanged ||
        title !== existingItem.title ||
        priceText !== String(existingItem.priceThb) ||
        categoryId !== String(existingItem.categoryId) ||
        dormBuildingId !== baseDormId ||
        description !== existingItem.description ||
        tagsChanged ||
        line !== (existingItem.contactLinks?.line ?? "") ||
        instagram !== (existingItem.contactLinks?.instagram ?? "") ||
        facebook !== (existingItem.contactLinks?.facebook ?? "");
      if (!hasEditChanges) {
        clearListingDraft(draftKey);
        return;
      }
    } else {
      const hasAnyInput =
        title.trim() !== "" ||
        description.trim() !== "" ||
        priceText.trim() !== "" ||
        tags.length > 0 ||
        uploadedIds.length > 0;
      if (!hasAnyInput) {
        clearListingDraft(draftKey);
        return;
      }
    }

    saveListingDraft(draftKey, {
      userId,
      title,
      description,
      priceText,
      categoryId,
      dormBuildingId,
      tags,
      contactLinks: { line, instagram, facebook },
      uploadIds: uploadedIds,
      editImages,
      updatedAt: Date.now(),
    });
  }, [
    hydrated,
    draftKey,
    mode,
    existingItem,
    userId,
    title,
    description,
    priceText,
    categoryId,
    dormBuildingId,
    tags,
    line,
    instagram,
    facebook,
    tiles,
    publishedItem,
  ]);

  const categoryOptions: SelectOption[] = useMemo(
    () =>
      meta.categories.map((c) => ({
        value: String(c.id),
        label: c.nameTh,
      })),
    [meta.categories],
  );

  const dormOptions: SelectOption[] = useMemo(
    () => [
      {
        value: "",
        label: "ไม่ระบุตึก",
        description: SELL_FORM_COPY.noDormDescription,
      },
      ...meta.dormBuildings.map((d) => ({
        value: String(d.id),
        label: d.nameTh,
      })),
    ],
    [meta.dormBuildings],
  );

  const contactsDifferFromSaved =
    mode === "create" &&
    hasSavedContacts &&
    (line.trim() !== (savedContacts?.line ?? "") ||
      instagram.trim() !== (savedContacts?.instagram ?? "") ||
      facebook.trim() !== (savedContacts?.facebook ?? ""));

  const predefinedTagSet = useMemo(
    () =>
      new Set(
        meta.predefinedTags
          .map((t) => normalizeTag(t))
          .filter((t): t is string => Boolean(t)),
      ),
    [meta.predefinedTags],
  );

  const showSaveContactsCheckbox =
    mode === "create" && (!hasSavedContacts || contactsDifferFromSaved);

  /**
   * Adds each piece of typed text as a tag (normalized: no leading #, lower-case English,
   * duplicates count once). Shows the tags error at the limit or on an invalid piece.
   */
  function addTagsFromText(pieces: string[]) {
    const next = [...tags];
    let invalid = false;
    for (const raw of pieces) {
      if (raw.trim() === "") continue;
      const normalized = normalizeTag(raw);
      if (!normalized) {
        invalid = true;
        continue;
      }
      if (next.includes(normalized)) continue;
      if (next.length >= LIMITS.tagsPerListing) {
        invalid = true;
        break;
      }
      next.push(normalized);
    }
    if (next.length !== tags.length) setTags(next);
    setFieldErrors((prev) => ({ ...prev, tags: invalid ? SELL_FIELD_COPY.tags : undefined }));
  }

  function commitTagInput() {
    if (customTag.trim() === "") return;
    addTagsFromText([customTag]);
    setCustomTag("");
  }

  function handleTagInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    const value = e.target.value;
    // A comma (typed or pasted) ends a tag, as Enter does; some mobile keyboards never send Enter.
    if (/[,，]/.test(value)) {
      const parts = value.split(/[,，]/);
      const rest = parts.pop() ?? "";
      addTagsFromText(parts);
      setCustomTag(rest);
      return;
    }
    // Picking a suggested tag from the list (not typing it) adds it straight away.
    const inputType = (e.nativeEvent as InputEvent).inputType as string | undefined;
    const picked = normalizeTag(value);
    if (
      inputType !== "insertText" &&
      !inputType?.startsWith("delete") &&
      picked &&
      predefinedTagSet.has(picked)
    ) {
      addTagsFromText([value]);
      setCustomTag("");
      return;
    }
    setCustomTag(value);
  }

  function scrollToFirstError(errors: FieldErrorMap) {
    const order: Array<keyof FieldErrorMap> = [
      "images",
      "title",
      "priceThb",
      "categoryId",
      "dormBuildingId",
      "description",
      "tags",
      "contactLinks",
      "line",
      "instagram",
      "facebook",
      "contactVisibilityAck",
    ];
    for (const key of order) {
      if (errors[key]) {
        const el = document.getElementById(`field-${key}`);
        el?.scrollIntoView({ behavior: "smooth", block: "center" });
        return;
      }
    }
  }

  function mapServerFieldErrors(fields: Record<string, string>): FieldErrorMap {
    const mapped: FieldErrorMap = {};
    for (const key of Object.keys(fields)) {
      if (
        key === "uploadIds" ||
        key.startsWith("uploadIds.") ||
        key === "images" ||
        key.startsWith("images.")
      ) {
        mapped.images = SELL_FIELD_COPY.images(photoLimits.min);
      } else if (key === "title") {
        mapped.title = SELL_FIELD_COPY.title;
      } else if (key === "priceThb") {
        mapped.priceThb = SELL_FIELD_COPY.priceThb;
      } else if (key === "categoryId") {
        mapped.categoryId = SELL_FIELD_COPY.categoryId;
      } else if (key === "dormBuildingId") {
        mapped.dormBuildingId = SELL_FIELD_COPY.dormBuildingId;
      } else if (key === "description") {
        mapped.description = SELL_FIELD_COPY.description;
      } else if (key === "tags" || key.startsWith("tags.")) {
        mapped.tags = SELL_FIELD_COPY.tags;
      } else if (key === "contactLinks") {
        mapped.contactLinks = SELL_FIELD_COPY.contactLinks;
      } else if (key === "contactLinks.line") {
        mapped.line = SELL_FIELD_COPY.line;
      } else if (key === "contactLinks.instagram") {
        mapped.instagram = SELL_FIELD_COPY.instagram;
      } else if (key === "contactLinks.facebook") {
        mapped.facebook = SELL_FIELD_COPY.facebook;
      } else if (key === "contactVisibilityAck") {
        mapped.contactVisibilityAck = SELL_FIELD_COPY.contactVisibilityAck;
      }
    }
    return mapped;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setBannerError(null);
    setStateConflict(false);

    const nextErrors: FieldErrorMap = {};

    const hasUploading = tiles.some(
      (t) => t.kind === "upload" && (t.status === "preparing" || t.status === "uploading"),
    );
    const hasFailed = tiles.some((t) => t.kind === "upload" && t.status === "failed");
    const readyTiles = tiles.filter(
      (t) =>
        t.kind === "existing" ||
        (t.kind === "upload" && t.status === "done" && Boolean(t.uploadId)),
    );

    if (hasUploading) {
      nextErrors.images = "รอให้อัปโหลดรูปเสร็จก่อนลงประกาศ";
    } else if (hasFailed) {
      nextErrors.images = "ลบรูปที่อัปโหลดไม่สำเร็จหรือแตะลองใหม่ก่อนลงประกาศ";
    } else if (readyTiles.length < photoLimits.min) {
      nextErrors.images = SELL_FIELD_COPY.images(photoLimits.min);
    } else if (readyTiles.length > photoLimits.max) {
      nextErrors.images = PHOTO_UPLOAD_COPY.tooManySelected(photoLimits.max);
    }

    const cleanedTitle = cleanSingleLine(title);
    const titleLen = codePointLength(cleanedTitle);
    if (titleLen < LIMITS.titleChars.min || titleLen > LIMITS.titleChars.max) {
      nextErrors.title = SELL_FIELD_COPY.title;
    }

    const parsedPrice =
      /^\d+$/.test(priceText.trim()) ? Number.parseInt(priceText.trim(), 10) : Number.NaN;
    if (
      !Number.isInteger(parsedPrice) ||
      parsedPrice < LIMITS.priceThb.min ||
      parsedPrice > LIMITS.priceThb.max
    ) {
      nextErrors.priceThb = SELL_FIELD_COPY.priceThb;
    }

    const parsedCategoryId = Number.parseInt(categoryId, 10);
    if (!Number.isInteger(parsedCategoryId) || parsedCategoryId <= 0) {
      nextErrors.categoryId = SELL_FIELD_COPY.categoryId;
    }

    const cleanedDescription = cleanMultiline(description);
    if (codePointLength(cleanedDescription) > LIMITS.descriptionMaxChars) {
      nextErrors.description = SELL_FIELD_COPY.description;
    }

    const contactCheck = normalizeContactLinks({ line, instagram, facebook });
    if (!contactCheck.ok) {
      if (contactCheck.fields["contactLinks"]) {
        nextErrors.contactLinks = SELL_FIELD_COPY.contactLinks;
      }
      if (contactCheck.fields["contactLinks.line"]) {
        nextErrors.line = SELL_FIELD_COPY.line;
      }
      if (contactCheck.fields["contactLinks.instagram"]) {
        nextErrors.instagram = SELL_FIELD_COPY.instagram;
      }
      if (contactCheck.fields["contactLinks.facebook"]) {
        nextErrors.facebook = SELL_FIELD_COPY.facebook;
      }
    }

    if (mode === "create" && !contactVisibilityAck) {
      nextErrors.contactVisibilityAck = SELL_FIELD_COPY.contactVisibilityAck;
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      showToast(SELL_FORM_COPY.missingFields(Object.keys(nextErrors).length, mode === "edit"), {
        tone: "alert",
      });
      scrollToFirstError(nextErrors);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);

    const parsedDormId = dormBuildingId ? Number.parseInt(dormBuildingId, 10) : null;
    const rawContactPayload = {
      ...(line.trim() ? { line: line.trim() } : {}),
      ...(instagram.trim() ? { instagram: instagram.trim() } : {}),
      ...(facebook.trim() ? { facebook: facebook.trim() } : {}),
    };

    try {
      if (mode === "create") {
        const uploadIds = readyTiles
          .filter(
            (t): t is Extract<PhotoTile, { kind: "upload" }> =>
              t.kind === "upload" && Boolean(t.uploadId),
          )
          .map((t) => t.uploadId as string);

        const res = await publishListingAction({
          title: cleanedTitle,
          description: cleanedDescription,
          priceThb: parsedPrice,
          categoryId: parsedCategoryId,
          dormBuildingId: parsedDormId,
          tags,
          contactLinks: rawContactPayload,
          uploadIds,
          contactVisibilityAck: true,
          saveContactsAsDefault: showSaveContactsCheckbox ? saveContactsAsDefault : undefined,
        });

        if (res.ok) {
          invalidateSearchSuggestions();
          clearListingDraft(draftKey);
          setPublishedNowIso(new Date().toISOString());
          setPublishedItem(res.item);
          // Mark the success panel in the URL, so the "ลงขาย" links (which point at /sell, this
          // page) are a real change of URL and CreateListingForm starts a fresh form.
          window.history.replaceState(
            window.history.state,
            "",
            `/sell?${PUBLISHED_PARAM}=${encodeURIComponent(res.item.id)}`,
          );
          return;
        }

        if (res.code === "UNAUTHENTICATED") {
          clearHeaderProfile();
          setSessionExpiredOpen(true);
          return;
        }
        if (res.code === "POLICY_ACK_REQUIRED") {
          router.push(`/welcome?next=${encodeURIComponent("/sell")}`);
          return;
        }
        if (res.code === "QUOTA_EXCEEDED") {
          setLimitReachedQuota(res.quota ?? { live: initialQuota.max, max: initialQuota.max });
          return;
        }
        if (res.code === "IMAGE_INVALID") {
          const badIdx = tiles.findIndex(
            (t) => t.kind === "upload" && t.uploadId === res.uploadId,
          );
          if (badIdx >= 0) {
            const msg = PHOTO_UPLOAD_COPY.imageInvalidAtIndex(badIdx + 1);
            setTiles((prev) =>
              prev.map((t, i) =>
                i === badIdx && t.kind === "upload"
                  ? { ...t, status: "failed", errorMessage: msg }
                  : t,
              ),
            );
            setFieldErrors({ images: msg });
            scrollToFirstError({ images: msg });
          } else {
            setFieldErrors({ images: PHOTO_UPLOAD_COPY.unsupportedFormat });
          }
          return;
        }
        if (res.code === "VALIDATION_FAILED") {
          const mapped = res.fields ? mapServerFieldErrors(res.fields) : {};
          setFieldErrors(mapped);
          if (Object.keys(mapped).length > 0) {
            scrollToFirstError(mapped);
          } else {
            setBannerError(sellBannerErrorCopy("VALIDATION_FAILED"));
          }
          return;
        }
        setBannerError(
          sellBannerErrorCopy(res.code, {
            retryAfterSec: res.retryAfterSec,
            max: initialQuota.max,
          }),
        );
      } else if (existingItem) {
        const imageEntries = readyTiles.map((t) =>
          t.kind === "existing"
            ? { imageId: t.imageId }
            : { uploadId: t.uploadId as string },
        );

        const res = await editListingAction(existingItem.id, {
          title: cleanedTitle,
          description: cleanedDescription,
          priceThb: parsedPrice,
          categoryId: parsedCategoryId,
          dormBuildingId: parsedDormId,
          tags,
          contactLinks: rawContactPayload,
          images: imageEntries,
        });

        if (res.ok) {
          invalidateSearchSuggestions();
          clearListingDraft(draftKey);
          showToast("บันทึกการแก้ไขแล้ว");
          router.push(`/items/${res.item.id}`);
          router.refresh();
          return;
        }

        if (res.code === "UNAUTHENTICATED") {
          clearHeaderProfile();
          setSessionExpiredOpen(true);
          return;
        }
        if (res.code === "POLICY_ACK_REQUIRED") {
          router.push(
            `/welcome?next=${encodeURIComponent(`/items/${existingItem.id}/edit`)}`,
          );
          return;
        }
        if (res.code === "INVALID_STATE") {
          setStateConflict(true);
          setBannerError(sellBannerErrorCopy("INVALID_STATE", { isEdit: true }));
          return;
        }
        if (res.code === "IMAGE_INVALID") {
          const badIdx = tiles.findIndex(
            (t) => t.kind === "upload" && t.uploadId === res.uploadId,
          );
          if (badIdx >= 0) {
            const msg = PHOTO_UPLOAD_COPY.imageInvalidAtIndex(badIdx + 1);
            setTiles((prev) =>
              prev.map((t, i) =>
                i === badIdx && t.kind === "upload"
                  ? { ...t, status: "failed", errorMessage: msg }
                  : t,
              ),
            );
            setFieldErrors({ images: msg });
            scrollToFirstError({ images: msg });
          } else {
            setFieldErrors({ images: PHOTO_UPLOAD_COPY.unsupportedFormat });
            scrollToFirstError({ images: PHOTO_UPLOAD_COPY.unsupportedFormat });
          }
          return;
        }
        if (res.code === "VALIDATION_FAILED") {
          const mapped = res.fields ? mapServerFieldErrors(res.fields) : {};
          setFieldErrors(mapped);
          if (Object.keys(mapped).length > 0) {
            scrollToFirstError(mapped);
          } else {
            setBannerError(sellBannerErrorCopy("VALIDATION_FAILED", { isEdit: true }));
          }
          return;
        }
        setBannerError(
          sellBannerErrorCopy(res.code, {
            retryAfterSec: res.retryAfterSec,
            isEdit: true,
          }),
        );
      }
    } catch (err) {
      if (isNextControlFlowError(err)) throw err;
      setBannerError(sellBannerErrorCopy("OFFLINE", { isEdit: mode === "edit" }));
    } finally {
      setSubmitting(false);
    }
  }

  const isEdit = mode === "edit";
  const pageTitle = isEdit ? SELL_FORM_COPY.editTitle : SELL_FORM_COPY.createTitle;

  function dormLookup(id: string | number | null | undefined) {
    if (id === null || id === undefined || id === "") return null;
    return meta.dormBuildings.find((d) => String(d.id) === String(id)) ?? null;
  }

  if (limitReachedQuota) {
    return (
      <>
        <AppBar title={SELL_FORM_COPY.createTitle} backHref="/" />
        <div className={PAGE_CONTAINER_CLASS}>
          <SellPageHeader
            crumbs={[{ label: "หน้าแรก", href: "/" }]}
            title={SELL_FORM_COPY.createTitle}
            subtitle={SELL_FORM_COPY.createSubtitle}
            pill={
              <HeaderPill tone="warning" icon="info">
                {SELL_FORM_COPY.quotaPill(limitReachedQuota.live, limitReachedQuota.max)}
              </HeaderPill>
            }
          />
          <div className="md:mt-10 md:flex md:justify-center">
            <LimitReachedCard quota={limitReachedQuota} />
          </div>
        </div>
      </>
    );
  }

  // Published success panel: replaces the form in place, with no redirect
  if (publishedItem) {
    const publishedNow = new Date(publishedNowIso ?? publishedItem.publishedAt);
    return (
      <>
        <AppBar title={SELL_FORM_COPY.createTitle} backHref="/" />
        <div className="mx-auto w-full max-w-[520px] px-4 pt-4 pb-10 md:px-6 md:py-12">
          <div className="flex flex-col items-center gap-3.5 rounded-[16px] border border-border bg-surface px-5 py-6 text-center md:p-8">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-success-soft text-success">
              <Check className="h-7 w-7" aria-hidden="true" />
            </div>
            <h1 className="text-[20px] leading-[30px] font-semibold text-text">
              {SELL_FORM_COPY.publishedTitle}
            </h1>
            <p className="text-[15px] leading-[24px] text-text-muted">
              {SELL_FORM_COPY.publishedSubtitle(
                formatTimeUntilThai("หมดอายุใน", publishedItem.expiresAt, publishedNow),
                formatThaiShortDate(publishedItem.expiresAt),
              )}
            </p>

            <ItemCard
              item={publishedItem}
              dorm={dormLookup(publishedItem.dormBuildingId)}
              nowIso={publishedNow.toISOString()}
              className="w-[171px] text-left md:w-[220px]"
            />

            <div className="flex w-full flex-col gap-3.5">
              <ShareButton
                item={{
                  id: publishedItem.id,
                  title: publishedItem.title,
                  priceThb: publishedItem.priceThb,
                }}
                label="แชร์ประกาศ"
                variant="primary"
                size="lg"
                fullWidth
              />
              <Link
                href={`/items/${publishedItem.id}`}
                className={buttonClasses({ variant: "secondary", size: "lg", fullWidth: true })}
              >
                ดูประกาศ
              </Link>
              <Link
                href="/me/listings"
                className={buttonClasses({ variant: "ghost", size: "lg", fullWidth: true })}
              >
                ไปที่ประกาศของฉัน
              </Link>
            </div>

            <AfterPublishSteps expiryEmailOn={expiryEmailOn} />
          </div>
        </div>
      </>
    );
  }

  const returnPath =
    isEdit && existingItem ? `/items/${existingItem.id}/edit` : "/sell";

  const editUntilLabel =
    isEdit && existingItem && nowIso
      ? formatTimeUntilThai("หมดอายุใน", existingItem.expiresAt, new Date(nowIso))
      : null;
  const mobileNotice = isEdit
    ? editUntilLabel
      ? SELL_FORM_COPY.editExpiryNotice(editUntilLabel)
      : null
    : SELL_FORM_COPY.quotaNotice(initialQuota.live, initialQuota.max);

  const previewPrice = /^\d+$/.test(priceText.trim())
    ? Number.parseInt(priceText.trim(), 10)
    : null;
  const coverTile = tiles[0];
  const previewPhoto: PreviewPhoto = !coverTile
    ? null
    : coverTile.kind === "existing"
      ? { kind: "stored", baseUrl: coverTile.baseUrl }
      : coverTile.previewUrl
        ? { kind: "local", url: coverTile.previewUrl }
        : null;
  const previewTime =
    isEdit && existingItem && nowIso
      ? formatRelativeThaiTime(existingItem.publishedAt, new Date(nowIso))
      : SELL_FORM_COPY.previewJustPosted;

  const dormFromProfile =
    !isEdit &&
    profile.defaultDormBuildingId !== null &&
    profile.defaultDormBuildingId !== undefined &&
    dormBuildingId === String(profile.defaultDormBuildingId);
  const showPrefilledContacts = !isEdit && hasSavedContacts && !contactsDifferFromSaved;

  function cancelEditing() {
    for (const tile of tiles) {
      if (tile.kind === "upload" && tile.uploadId) {
        ignoreActionRejection(discardUploadAction(tile.uploadId));
      }
    }
    clearListingDraft(draftKey);
    router.push("/me/listings");
  }

  return (
    <>
      <AppBar title={pageTitle} backHref="/me/listings" />

      <div className={PAGE_CONTAINER_CLASS}>
        <SellPageHeader
          crumbs={
            isEdit
              ? [{ label: "ประกาศของฉัน", href: "/me/listings" }]
              : [{ label: "หน้าแรก", href: "/" }]
          }
          title={pageTitle}
          subtitle={
            isEdit
              ? editUntilLabel
                ? SELL_FORM_COPY.editExpiryNotice(editUntilLabel)
                : null
              : SELL_FORM_COPY.createSubtitle
          }
          pill={
            isEdit ? (
              editUntilLabel ? (
                <HeaderPill tone="neutral" icon="clock">
                  {editUntilLabel}
                </HeaderPill>
              ) : null
            ) : (
              <HeaderPill tone="info" icon="info">
                {SELL_FORM_COPY.quotaPill(initialQuota.live, initialQuota.max)}
              </HeaderPill>
            )
          }
        />

        {mobileNotice ? (
          <div
            data-testid="sell-mobile-notice"
            className="mb-5 flex items-start gap-2.5 rounded-[12px] bg-info-soft p-3 md:hidden"
          >
            <Info className="h-5 w-5 shrink-0 text-info" aria-hidden="true" />
            <p className="text-[13px] leading-[20px] text-text">{mobileNotice}</p>
          </div>
        ) : null}

        <div className="md:mt-6 md:grid md:grid-cols-[minmax(0,1fr)_340px] md:items-start md:gap-8">
          <form onSubmit={(e) => void handleSubmit(e)} noValidate className="flex flex-col gap-5">
            {/* Photos */}
            <section id="field-images" className={SECTION_CLASS}>
              <PhotoUploader
                tiles={tiles}
                minPhotos={photoLimits.min}
                maxPhotos={photoLimits.max}
                maxUnpublishedUploads={meta.limits.maxUnpublishedUploads}
                onChange={(action) => {
                  setTiles(action);
                  setFieldErrors((prev) => (prev.images ? { ...prev, images: undefined } : prev));
                }}
                error={fieldErrors.images}
                disabled={submitting || isOffline}
                onSessionExpired={() => setSessionExpiredOpen(true)}
                onPolicyAckRequired={() =>
                  router.push(
                    `/welcome?next=${encodeURIComponent(
                      isEdit && existingItem ? `/items/${existingItem.id}/edit` : "/sell",
                    )}`,
                  )
                }
                mode={mode}
              />
            </section>

            {/* Listing details */}
            <section className={`${SECTION_CLASS} gap-5 md:gap-4`}>
              <h2 className="hidden text-[17px] leading-[26px] font-semibold text-text md:block">
                ข้อมูลสินค้า
              </h2>

              <div id="field-title">
                <TextField
                  id="input-title"
                  label="ชื่อสินค้า"
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    setFieldErrors((prev) => ({ ...prev, title: undefined }));
                  }}
                  placeholder="เช่น พัดลมตั้งพื้น Hatari 16 นิ้ว ใช้งานได้ปกติ"
                  helperText={`${codePointLength(title)}/${LIMITS.titleChars.max}`}
                  error={fieldErrors.title}
                  disabled={submitting}
                />
              </div>

              <div className="grid grid-cols-2 gap-x-3 gap-y-5 md:grid-cols-3 md:gap-4">
                <div id="field-priceThb" className="col-span-2 md:col-span-1">
                  <TextField
                    id="input-price"
                    label="ราคา (บาท)"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={LIMITS.priceThb.max}
                    value={priceText}
                    onChange={(e) => {
                      setPriceText(e.target.value);
                      setFieldErrors((prev) => ({ ...prev, priceThb: undefined }));
                    }}
                    placeholder="0 ถ้าให้ฟรี"
                    error={fieldErrors.priceThb}
                    disabled={submitting}
                  />
                </div>

                <div id="field-categoryId" className="min-w-0">
                  <Select
                    id="input-category"
                    label="หมวดหมู่"
                    placeholder="เลือกหมวดหมู่"
                    sheetTitle="เลือกหมวดหมู่"
                    flatSheet
                    value={categoryId}
                    onChange={(val) => {
                      setCategoryId(val);
                      setFieldErrors((prev) => ({ ...prev, categoryId: undefined }));
                    }}
                    options={categoryOptions}
                    error={fieldErrors.categoryId}
                    disabled={submitting}
                  />
                </div>

                <div id="field-dormBuildingId" className="flex min-w-0 flex-col gap-1.5">
                  <Select
                    id="input-dorm"
                    label="ตึก (ไม่บังคับ)"
                    placeholder="ไม่ระบุตึก"
                    sheetTitle="เลือกตึก"
                    sheetSubtitle="ไม่บังคับ"
                    flatSheet
                    value={dormBuildingId}
                    onChange={(val) => {
                      setDormBuildingId(val);
                      setFieldErrors((prev) => ({ ...prev, dormBuildingId: undefined }));
                    }}
                    options={dormOptions}
                    error={fieldErrors.dormBuildingId}
                    disabled={submitting}
                  />
                  {dormFromProfile ? (
                    <p className="hidden text-[15px] leading-[22px] text-text-muted md:block">
                      {SELL_FORM_COPY.dormFromProfile}
                    </p>
                  ) : null}
                </div>
              </div>

              <div id="field-description">
                <TextareaField
                  id="input-description"
                  label="รายละเอียด"
                  rows={4}
                  value={description}
                  onChange={(e) => {
                    setDescription(e.target.value);
                    setFieldErrors((prev) => ({ ...prev, description: undefined }));
                  }}
                  placeholder="สภาพสินค้า ระยะเวลาที่ใช้งาน ตำหนิ หรือเงื่อนไขการนัดรับ"
                  helperText={`${codePointLength(description)}/${LIMITS.descriptionMaxChars}`}
                  error={fieldErrors.description}
                  disabled={submitting}
                />
              </div>

              {/* Tags: type and press Enter (or a comma); suggestions come from the datalist */}
              <div id="field-tags" className="flex flex-col gap-2">
                <TextField
                  id="input-tags"
                  label={SELL_FORM_COPY.tagsLabel}
                  value={customTag}
                  onChange={handleTagInputChange}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      commitTagInput();
                    }
                  }}
                  onBlur={commitTagInput}
                  list="sell-tag-suggestions"
                  enterKeyHint="enter"
                  autoComplete="off"
                  placeholder={SELL_FORM_COPY.tagsPlaceholder}
                  error={fieldErrors.tags}
                  disabled={submitting || tags.length >= LIMITS.tagsPerListing}
                />
                <datalist id="sell-tag-suggestions">
                  {[...predefinedTagSet]
                    .filter((t) => !tags.includes(t))
                    .map((t) => (
                      <option key={t} value={t} />
                    ))}
                </datalist>
                {tags.length > 0 ? (
                  <ul className="flex flex-wrap gap-2" aria-label="แท็กที่ใส่แล้ว">
                    {tags.map((tag) => (
                      <li
                        key={tag}
                        className="inline-flex h-[34px] items-center gap-1.5 rounded-full border border-primary bg-primary-soft pr-2.5 pl-3.5 text-[13px] leading-[18px] font-medium text-primary md:h-8 md:rounded-[14px] md:border-transparent md:pr-2 md:pl-2.5 md:text-[15px] md:leading-[22px]"
                      >
                        <span>#{tag}</span>
                        <button
                          type="button"
                          onClick={() => {
                            setTags((prev) => prev.filter((t) => t !== tag));
                            setFieldErrors((prev) => ({ ...prev, tags: undefined }));
                          }}
                          disabled={submitting}
                          aria-label={`ลบแท็ก ${tag}`}
                          className="inline-flex h-5 w-5 items-center justify-center rounded-full hover:bg-primary/10 cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </section>

            {/* Contact links */}
            <section id="field-contactLinks" className={`${SECTION_CLASS} gap-3 md:gap-4`}>
              <div>
                <h2 className="text-[17px] leading-[26px] font-semibold text-text">ช่องทางติดต่อ</h2>
                <p className="mt-1.5 text-[13px] leading-[20px] text-text-muted md:mt-0.5 md:text-[15px] md:leading-[22px]">
                  {SELL_FORM_COPY.contactsSubtitle}
                </p>
              </div>

              {fieldErrors.contactLinks ? (
                <p role="alert" className="text-[13px] leading-[20px] text-danger md:text-[15px] md:leading-[22px]">
                  {fieldErrors.contactLinks}
                </p>
              ) : null}

              <div className="grid grid-cols-1 gap-3 md:grid-cols-3 md:gap-4">
                <div id="field-line" className="min-w-0">
                  <TextField
                    id="input-line"
                    label="LINE ID"
                    value={line}
                    onChange={(e) => {
                      setLine(e.target.value);
                      setFieldErrors((prev) => ({ ...prev, contactLinks: undefined, line: undefined }));
                    }}
                    placeholder="LINE ID หรือลิงก์ line.me"
                    error={fieldErrors.line}
                    disabled={submitting}
                  />
                </div>

                <div id="field-instagram" className="min-w-0">
                  <TextField
                    id="input-instagram"
                    label="Instagram"
                    value={instagram}
                    onChange={(e) => {
                      setInstagram(e.target.value);
                      setFieldErrors((prev) => ({
                        ...prev,
                        contactLinks: undefined,
                        instagram: undefined,
                      }));
                    }}
                    placeholder="@username"
                    error={fieldErrors.instagram}
                    disabled={submitting}
                  />
                </div>

                <div id="field-facebook" className="min-w-0">
                  <TextField
                    id="input-facebook"
                    label="Facebook (ลิงก์โปรไฟล์)"
                    value={facebook}
                    onChange={(e) => {
                      setFacebook(e.target.value);
                      setFieldErrors((prev) => ({
                        ...prev,
                        contactLinks: undefined,
                        facebook: undefined,
                      }));
                    }}
                    placeholder="https://facebook.com/..."
                    error={fieldErrors.facebook}
                    disabled={submitting}
                  />
                </div>
              </div>

              {showPrefilledContacts ? (
                <p className="flex flex-wrap items-center gap-1.5 text-[13px] leading-[20px] text-text-muted md:text-[15px] md:leading-[22px]">
                  <Check className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                  <span>{SELL_FORM_COPY.prefilledContacts}</span>
                  <span aria-hidden="true" className="text-text-subtle">
                    ·
                  </span>
                  <Link href="/me/profile" className="text-primary hover:underline">
                    จัดการในโปรไฟล์
                  </Link>
                </p>
              ) : null}

              {showSaveContactsCheckbox ? (
                <div className="pt-1">
                  <Checkbox
                    id="save-contacts-default"
                    checked={saveContactsAsDefault}
                    onChange={setSaveContactsAsDefault}
                    disabled={submitting}
                    label={
                      hasSavedContacts
                        ? SELL_FORM_COPY.updateSavedContacts
                        : SELL_FORM_COPY.rememberContacts
                    }
                    description={SELL_FORM_COPY.rememberContactsDescription}
                  />
                </div>
              ) : null}

              {mode === "create" ? (
                <div
                  id="field-contactVisibilityAck"
                  className={[
                    "mt-2 rounded-[12px] border bg-surface p-3 md:mt-0 md:bg-surface-muted md:px-3.5",
                    fieldErrors.contactVisibilityAck
                      ? "border-danger"
                      : "border-border md:border-transparent",
                  ].join(" ")}
                >
                  <Checkbox
                    id="contact-visibility-ack"
                    checked={contactVisibilityAck}
                    onChange={(checked) => {
                      setContactVisibilityAck(checked);
                      if (checked) {
                        setFieldErrors((prev) => ({ ...prev, contactVisibilityAck: undefined }));
                      }
                    }}
                    disabled={submitting}
                    error={fieldErrors.contactVisibilityAck}
                    label={SELL_FORM_COPY.contactAck}
                  />
                </div>
              ) : null}
            </section>

            {bannerError ? (
              <div
                role="alert"
                className="flex items-start justify-between gap-3 rounded-[12px] bg-danger-soft px-4 py-3 text-[13px] leading-[20px] text-danger md:text-[15px] md:leading-[22px]"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <p>{bannerError}</p>
                </div>
                {stateConflict ? (
                  <Button variant="secondary" size="sm" onClick={() => router.refresh()}>
                    รีเฟรช
                  </Button>
                ) : null}
              </div>
            ) : null}

            {/* Actions: buttons on the right and the note on the left on desktop */}
            <div className="flex flex-col gap-4 md:flex-row-reverse md:items-center md:justify-between">
              <div className="flex flex-col gap-2 md:flex-row-reverse md:gap-2.5">
                <Button
                  type="submit"
                  variant="primary"
                  size="lg"
                  fullWidth
                  className="md:w-auto"
                  loading={submitting}
                  disabled={isOffline}
                >
                  {submitting
                    ? isEdit
                      ? SELL_FORM_COPY.savingTitle
                      : SELL_FORM_COPY.publishingTitle
                    : isEdit
                      ? "บันทึกการแก้ไข"
                      : "ลงประกาศ"}
                </Button>
                {isEdit ? (
                  <Button
                    variant="ghost"
                    size="lg"
                    fullWidth
                    className="md:hidden"
                    disabled={submitting}
                    onClick={cancelEditing}
                  >
                    ยกเลิก
                  </Button>
                ) : null}
                <Button
                  variant="secondary"
                  size="lg"
                  className="hidden md:inline-flex"
                  disabled={submitting}
                  onClick={cancelEditing}
                >
                  ยกเลิก
                </Button>
              </div>
              <p
                className={[
                  "text-center text-[12px] leading-[18px] text-text-muted md:text-left md:text-[15px] md:leading-[22px]",
                  isEdit ? "hidden md:block" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {isEdit ? SELL_FORM_COPY.editSavedNote : SELL_FORM_COPY.expiryNote}
              </p>
            </div>
          </form>

          {/* Desktop side column: live preview, prohibited items, and how publishing works */}
          <aside className="hidden md:sticky md:top-24 md:flex md:flex-col md:gap-4">
            <div className="flex flex-col gap-3 rounded-[16px] border border-border bg-surface p-5">
              <div>
                <h2 className="text-[17px] leading-[26px] font-semibold text-text">
                  {SELL_FORM_COPY.previewTitle}
                </h2>
                <p className="mt-0.5 text-[15px] leading-[22px] text-text-muted">
                  {SELL_FORM_COPY.previewSubtitle}
                </p>
              </div>
              <ListingPreviewCard
                title={title}
                priceThb={previewPrice}
                dormName={dormLookup(dormBuildingId)?.nameTh ?? null}
                timeLabel={previewTime}
                photo={previewPhoto}
              />
            </div>

            <div className="flex flex-col gap-2.5 rounded-[16px] border border-border bg-surface p-5">
              <h2 className="text-[15px] leading-[24px] font-medium text-text">
                {SELL_FORM_COPY.prohibitedTitle}
              </h2>
              <p className="text-[15px] leading-[22px] text-text-muted">
                {SELL_FORM_COPY.prohibitedItems}
              </p>
              <Link
                href="/legal/terms"
                className="inline-flex items-center gap-1 self-start text-[15px] leading-[22px] font-medium text-primary hover:underline"
              >
                {SELL_FORM_COPY.termsLink}
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>

            <div className="flex items-start gap-2.5 rounded-[12px] bg-info-soft px-3.5 py-3">
              <Info className="mt-0.5 h-[18px] w-[18px] shrink-0 text-info" aria-hidden="true" />
              <p className="text-[15px] leading-[22px] text-text">
                {isEdit ? SELL_FORM_COPY.editSideNote : SELL_FORM_COPY.createSideNote}
              </p>
            </div>
          </aside>
        </div>
      </div>

      {/* Publishing lock: one server action, so no fake progress steps */}
      <Dialog open={submitting} onClose={() => {}} dismissible={false} maxWidthClass="max-w-[310px]">
        <div className="flex flex-col items-center gap-3 py-1 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-primary-soft text-primary">
            <RefreshCw className="h-7 w-7 motion-safe:animate-spin" aria-hidden="true" />
          </div>
          <p role="status" className="text-[17px] leading-[26px] font-semibold text-text">
            {isEdit ? SELL_FORM_COPY.savingTitle : SELL_FORM_COPY.publishingTitle}
          </p>
          <p className="text-[13px] leading-[20px] text-text-muted md:text-[15px] md:leading-[22px]">
            {SELL_FORM_COPY.publishingBody}
          </p>
        </div>
      </Dialog>

      {/* Session expired: the draft stays in sessionStorage, so nothing has to be typed again */}
      <Sheet
        open={sessionExpiredOpen}
        onClose={() => setSessionExpiredOpen(false)}
        hideCloseButton
        headerDivider={false}
      >
        <div className="flex flex-col items-center gap-3.5 pb-2 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-primary-soft text-primary">
            <Lock className="h-[26px] w-[26px]" aria-hidden="true" />
          </div>
          <h2 className="text-[20px] leading-[30px] font-semibold text-text">
            {SELL_FORM_COPY.sessionExpiredTitle}
          </h2>
          <p className="text-[15px] leading-[24px] text-text-muted">
            {isEdit ? SELL_FORM_COPY.sessionExpiredEditBody : SELL_FORM_COPY.sessionExpiredBody}
          </p>
          <GoogleSignInButton
            href={`/api/auth/google/start?next=${encodeURIComponent(returnPath)}`}
          />
          <Button
            variant="ghost"
            size="lg"
            fullWidth
            onClick={() => setSessionExpiredOpen(false)}
          >
            {SELL_FORM_COPY.later}
          </Button>
        </div>
      </Sheet>
    </>
  );
}

const PAGE_CONTAINER_CLASS =
  "mx-auto w-full max-w-[1152px] px-4 pt-4 pb-10 md:px-6 md:pt-7 md:pb-20";

/** Mobile: a flat stack of fields. Desktop: a bordered card. */
const SECTION_CLASS =
  "flex flex-col md:rounded-[16px] md:border md:border-border md:bg-surface md:p-6";

interface Crumb {
  label: string;
  href: string;
}

/** Desktop-only breadcrumb, page title, subtitle and status pill (mobile uses the AppBar). */
function SellPageHeader({
  crumbs,
  title,
  subtitle,
  pill,
}: {
  crumbs: Crumb[];
  title: string;
  subtitle: string | null;
  pill: React.ReactNode;
}) {
  return (
    <div className="hidden md:flex md:flex-col md:gap-6">
      <nav
        aria-label="ตำแหน่งหน้า"
        className="flex items-center gap-1.5 text-[15px] leading-[22px] text-text-muted"
      >
        {crumbs.map((crumb) => (
          <Fragment key={crumb.href}>
            <Link href={crumb.href} className="hover:text-primary transition-colors">
              {crumb.label}
            </Link>
            <ChevronRight className="h-3.5 w-3.5 text-text-subtle" aria-hidden="true" />
          </Fragment>
        ))}
        <span className="text-text" aria-current="page">
          {title}
        </span>
      </nav>
      <div className="flex items-center justify-between gap-6">
        <div className="min-w-0">
          <h1 className="text-[26px] leading-[36px] font-bold text-text">{title}</h1>
          {subtitle ? (
            <p className="mt-1 text-[15px] leading-[22px] text-text-muted">{subtitle}</p>
          ) : null}
        </div>
        {pill}
      </div>
    </div>
  );
}

const PILL_TONES = {
  info: { box: "bg-info-soft text-text", icon: "text-info" },
  warning: { box: "bg-warning-soft text-warning", icon: "text-warning" },
  neutral: { box: "bg-surface-muted text-text", icon: "text-text-muted" },
} as const;

function HeaderPill({
  tone,
  icon,
  children,
}: {
  tone: keyof typeof PILL_TONES;
  icon: "info" | "clock";
  children: React.ReactNode;
}) {
  const Icon = icon === "clock" ? Clock : Info;
  return (
    <span
      data-testid="sell-header-pill"
      className={[
        "inline-flex shrink-0 items-center gap-2 rounded-full px-3.5 py-2 text-[15px] leading-[22px] font-medium",
        PILL_TONES[tone].box,
      ].join(" ")}
    >
      <Icon className={`h-[18px] w-[18px] shrink-0 ${PILL_TONES[tone].icon}`} aria-hidden="true" />
      {children}
    </span>
  );
}
