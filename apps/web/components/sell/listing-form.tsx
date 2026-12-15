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
import { AlertTriangle, CheckCircle2, Loader2, Plus, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { editListingAction } from "@/app/items/[id]/edit/actions";
import { publishListingAction } from "@/app/sell/actions";
import { AppBar } from "@/components/layout/app-bar";
import { useSiteStatus } from "@/components/layout/status-provider";
import { ShareButton } from "@/components/listings/share-button";
import { Button, buttonClasses } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Chip } from "@/components/ui/chip";
import { Dialog, Sheet } from "@/components/ui/dialog";
import { GoogleSignInButton } from "@/components/ui/google-sign-in-button";
import { Select, type SelectOption } from "@/components/ui/select";
import { TextareaField, TextField } from "@/components/ui/text-field";
import { useToast } from "@/components/ui/toast";
import {
  PHOTO_UPLOAD_COPY,
  SELL_FIELD_COPY,
  sellBannerErrorCopy,
} from "@/lib/copy/errors";
import {
  clearListingDraft,
  editDraftKey,
  loadListingDraft,
  saveListingDraft,
  sellDraftKey,
  type ListingDraft,
} from "@/lib/draft-storage";
import { LimitReachedCard } from "./limit-reached-card";
import { PhotoUploader, type PhotoTile } from "./photo-uploader";

export interface ListingFormProps {
  mode: "create" | "edit";
  userId: string;
  meta: MetaResponse;
  profile: Profile;
  initialQuota: Quota;
  existingItem?: SellerItem;
}

type FieldErrorMap = Partial<
  Record<
    | "images"
    | "title"
    | "priceThb"
    | "categoryId"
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
  draftKey,
  initialDraft,
}: ListingFormProps & { draftKey: string; initialDraft: ListingDraft | null }) {
  const router = useRouter();
  const { showToast } = useToast();
  const { isOffline } = useSiteStatus();

  const savedContacts = profile.defaultContactLinks;
  const hasSavedContacts = Boolean(
    savedContacts?.line || savedContacts?.instagram || savedContacts?.facebook,
  );

  // Initial form state (hydrating from sessionStorage draft on client mount without effect setState)
  const [tiles, setTiles] = useState<PhotoTile[]>(() => {
    if (mode === "edit" && existingItem) {
      return existingItem.images.map((img) => ({
        kind: "existing",
        localId: img.id,
        imageId: img.id,
        baseUrl: img.baseUrl,
      }));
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
  const [title, setTitle] = useState(initialDraft?.title || existingItem?.title || "");
  const [priceText, setPriceText] = useState(
    initialDraft?.priceText || (existingItem ? String(existingItem.priceThb) : ""),
  );
  const [categoryId, setCategoryId] = useState(
    initialDraft?.categoryId || (existingItem ? String(existingItem.categoryId) : ""),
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
    initialDraft?.description || existingItem?.description || "",
  );
  const [tags, setTags] = useState<string[]>(
    initialDraft && initialDraft.tags.length > 0
      ? initialDraft.tags
      : existingItem?.tags ?? [],
  );
  const [customTag, setCustomTag] = useState("");

  const hasDraftContacts = Boolean(
    initialDraft?.contactLinks.line ||
      initialDraft?.contactLinks.instagram ||
      initialDraft?.contactLinks.facebook,
  );

  const [line, setLine] = useState(
    hasDraftContacts
      ? initialDraft?.contactLinks.line ?? ""
      : existingItem?.contactLinks?.line ?? (mode === "create" ? savedContacts?.line ?? "" : ""),
  );
  const [instagram, setInstagram] = useState(
    hasDraftContacts
      ? initialDraft?.contactLinks.instagram ?? ""
      : existingItem?.contactLinks?.instagram ??
          (mode === "create" ? savedContacts?.instagram ?? "" : ""),
  );
  const [facebook, setFacebook] = useState(
    hasDraftContacts
      ? initialDraft?.contactLinks.facebook ?? ""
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
  const [limitReachedQuota, setLimitReachedQuota] = useState<Quota | null>(
    mode === "create" && initialQuota.live >= initialQuota.max ? initialQuota : null,
  );
  const [sessionExpiredOpen, setSessionExpiredOpen] = useState(false);

  // Persist draft to sessionStorage while editing (cleared on publish/cancel)
  useEffect(() => {
    if (publishedItem) return;
    const uploadedIds = tiles
      .filter(
        (t): t is Extract<PhotoTile, { kind: "upload" }> =>
          t.kind === "upload" && t.status === "done" && Boolean(t.uploadId),
      )
      .map((t) => t.uploadId as string);

    const hasAnyInput =
      title.trim() !== "" ||
      description.trim() !== "" ||
      priceText.trim() !== "" ||
      uploadedIds.length > 0;
    if (!hasAnyInput) return;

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
      updatedAt: Date.now(),
    });
  }, [
    draftKey,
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
        description: "แสดงประกาศโดยไม่ระบุชื่อตึก",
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

  const showSaveContactsCheckbox =
    mode === "create" && (!hasSavedContacts || contactsDifferFromSaved);

  function togglePredefinedTag(rawTag: string) {
    const normalized = normalizeTag(rawTag);
    if (!normalized) return;
    setFieldErrors((prev) => ({ ...prev, tags: undefined }));
    if (tags.includes(normalized)) {
      setTags((prev) => prev.filter((t) => t !== normalized));
    } else if (tags.length < LIMITS.tagsPerListing) {
      setTags((prev) => [...prev, normalized]);
    } else {
      setFieldErrors((prev) => ({ ...prev, tags: SELL_FIELD_COPY.tags }));
    }
  }

  function addCustomTag() {
    const normalized = normalizeTag(customTag);
    if (!normalized) {
      if (customTag.trim() !== "") {
        setFieldErrors((prev) => ({ ...prev, tags: SELL_FIELD_COPY.tags }));
      }
      return;
    }
    if (tags.includes(normalized)) {
      setCustomTag("");
      return;
    }
    if (tags.length >= LIMITS.tagsPerListing) {
      setFieldErrors((prev) => ({ ...prev, tags: SELL_FIELD_COPY.tags }));
      return;
    }
    setTags((prev) => [...prev, normalized]);
    setCustomTag("");
    setFieldErrors((prev) => ({ ...prev, tags: undefined }));
  }

  function scrollToFirstError(errors: FieldErrorMap) {
    const order: Array<keyof FieldErrorMap> = [
      "images",
      "title",
      "priceThb",
      "categoryId",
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
      if (key === "uploadIds" || key === "images") mapped.images = SELL_FIELD_COPY.images;
      else if (key === "title") mapped.title = SELL_FIELD_COPY.title;
      else if (key === "priceThb") mapped.priceThb = SELL_FIELD_COPY.priceThb;
      else if (key === "categoryId") mapped.categoryId = SELL_FIELD_COPY.categoryId;
      else if (key === "description") mapped.description = SELL_FIELD_COPY.description;
      else if (key === "tags") mapped.tags = SELL_FIELD_COPY.tags;
      else if (key === "contactLinks") mapped.contactLinks = SELL_FIELD_COPY.contactLinks;
      else if (key === "contactLinks.line") mapped.line = SELL_FIELD_COPY.line;
      else if (key === "contactLinks.instagram") mapped.instagram = SELL_FIELD_COPY.instagram;
      else if (key === "contactLinks.facebook") mapped.facebook = SELL_FIELD_COPY.facebook;
      else if (key === "contactVisibilityAck")
        mapped.contactVisibilityAck = SELL_FIELD_COPY.contactVisibilityAck;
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
    } else if (readyTiles.length < LIMITS.imagesPerListing.min) {
      nextErrors.images = SELL_FIELD_COPY.images;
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
          clearListingDraft(draftKey);
          setPublishedItem(res.item);
          return;
        }

        if (res.code === "UNAUTHENTICATED") {
          setSessionExpiredOpen(true);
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
        if (res.code === "VALIDATION_FAILED" && res.fields) {
          const mapped = mapServerFieldErrors(res.fields);
          setFieldErrors(mapped);
          scrollToFirstError(mapped);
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
          clearListingDraft(draftKey);
          showToast("บันทึกการแก้ไขแล้ว");
          router.push(`/items/${res.item.id}`);
          router.refresh();
          return;
        }

        if (res.code === "UNAUTHENTICATED") {
          setSessionExpiredOpen(true);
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
          }
          return;
        }
        if (res.code === "VALIDATION_FAILED" && res.fields) {
          const mapped = mapServerFieldErrors(res.fields);
          setFieldErrors(mapped);
          scrollToFirstError(mapped);
          return;
        }
        setBannerError(
          sellBannerErrorCopy(res.code, {
            retryAfterSec: res.retryAfterSec,
            isEdit: true,
          }),
        );
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (limitReachedQuota) {
    return (
      <>
        <AppBar title="ลงขายสินค้า" backHref="/" />
        <div className="mx-auto w-full max-w-[720px] px-4 py-8 md:px-6 md:py-12">
          <LimitReachedCard quota={limitReachedQuota} />
        </div>
      </>
    );
  }

  // Published success panel (Figma 4.13) — swaps form in-place with no redirect
  if (publishedItem) {
    return (
      <>
        <AppBar title="ลงประกาศแล้ว" backHref="/" />
        <div className="mx-auto w-full max-w-[520px] px-4 py-8 md:px-6 md:py-12">
          <div className="flex flex-col items-center rounded-[20px] border border-border bg-surface p-6 text-center md:p-8">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-success-soft text-success">
              <CheckCircle2 className="h-8 w-8" aria-hidden="true" />
            </div>
            <h1 className="mt-4 text-[20px] leading-[30px] font-semibold text-text">
              ลงประกาศเรียบร้อยแล้ว
            </h1>
            <p className="mt-1.5 text-[14px] leading-[22px] text-text-muted md:text-[15px] md:leading-[24px]">
              “{publishedItem.title}” แสดงบนตลาดหอแล้ว 14 วัน
            </p>

            <div className="mt-6 flex w-full flex-col gap-2.5">
              <ShareButton
                item={{
                  id: publishedItem.id,
                  title: publishedItem.title,
                  priceThb: publishedItem.priceThb,
                }}
                label="แชร์ประกาศนี้"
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
          </div>
        </div>
      </>
    );
  }

  const returnPath =
    mode === "edit" && existingItem ? `/items/${existingItem.id}/edit` : "/sell";

  return (
    <>
      <AppBar title={mode === "edit" ? "แก้ไขประกาศ" : "ลงขายสินค้า"} backHref="/me/listings" />

      <div className="mx-auto w-full max-w-[760px] px-4 pt-5 md:px-6 md:pt-8">
        <div className="mb-5 hidden items-baseline justify-between md:flex">
          <div>
            <h1 className="text-[26px] leading-[36px] font-bold text-text">
              {mode === "edit" ? "แก้ไขประกาศ" : "ลงขายสินค้า"}
            </h1>
            <p className="mt-0.5 text-[15px] leading-[22px] text-text-muted">
              {mode === "edit"
                ? "การแก้ไขจะไม่เปลี่ยนวันหมดอายุของประกาศ"
                : `ประกาศแสดงผล 14 วัน · กำลังแสดงอยู่ ${initialQuota.live} / ${initialQuota.max} รายการ`}
            </p>
          </div>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} noValidate className="flex flex-col gap-6">
          {/* Section 1: Photos */}
          <section
            id="field-images"
            className="rounded-[16px] border border-border bg-surface p-5"
          >
            <PhotoUploader
              tiles={tiles}
              onChange={setTiles}
              error={fieldErrors.images}
              disabled={submitting || isOffline}
              onSessionExpired={() => setSessionExpiredOpen(true)}
            />
          </section>

          {/* Section 2: Details */}
          <section className="flex flex-col gap-4 rounded-[16px] border border-border bg-surface p-5">
            <h2 className="text-[16px] leading-[24px] font-semibold text-text md:text-[17px] md:leading-[26px]">
              รายละเอียดสินค้า
            </h2>

            <div id="field-title">
              <TextField
                id="input-title"
                label="ชื่อสินค้า"
                requiredMark
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setFieldErrors((prev) => ({ ...prev, title: undefined }));
                }}
                placeholder="เช่น พัดลมตั้งพื้น Hatari 16 นิ้ว ใช้งานได้ปกติ"
                counter={`${codePointLength(title)} / ${LIMITS.titleChars.max}`}
                error={fieldErrors.title}
                disabled={submitting}
              />
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div id="field-priceThb">
                <TextField
                  id="input-price"
                  label="ราคา"
                  requiredMark
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={LIMITS.priceThb.max}
                  prefixText="฿"
                  suffixText="บาท"
                  value={priceText}
                  onChange={(e) => {
                    setPriceText(e.target.value);
                    setFieldErrors((prev) => ({ ...prev, priceThb: undefined }));
                  }}
                  placeholder="0 ถ้าให้ฟรี"
                  helperText="ใส่จำนวนเต็ม 0–1,000,000 บาท"
                  error={fieldErrors.priceThb}
                  disabled={submitting}
                />
              </div>

              <div id="field-categoryId">
                <Select
                  id="input-category"
                  label="หมวดหมู่"
                  requiredMark
                  placeholder="เลือกหมวดหมู่"
                  sheetTitle="เลือกหมวดหมู่"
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
            </div>

            <Select
              id="input-dorm"
              label="ตึก (ไม่บังคับ)"
              placeholder="ไม่ระบุตึก"
              sheetTitle="เลือกตึก"
              value={dormBuildingId}
              onChange={setDormBuildingId}
              options={dormOptions}
              disabled={submitting}
            />

            <div id="field-description">
              <TextareaField
                id="input-description"
                label="รายละเอียดเพิ่มเติม"
                rows={4}
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value);
                  setFieldErrors((prev) => ({ ...prev, description: undefined }));
                }}
                placeholder="สภาพสินค้า ระยะเวลาที่ใช้งาน ตำหนิ หรือเงื่อนไขการนัดรับ"
                counter={`${codePointLength(description)} / ${LIMITS.descriptionMaxChars}`}
                error={fieldErrors.description}
                disabled={submitting}
              />
            </div>

            {/* Tags */}
            <div id="field-tags" className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between">
                <span className="text-[13px] leading-[18px] font-medium text-text md:text-[15px] md:leading-[22px]">
                  แท็ก (ไม่บังคับ)
                </span>
                <span className="text-[12px] leading-[18px] text-text-subtle md:text-[15px] md:leading-[22px]">
                  {tags.length} / {LIMITS.tagsPerListing} แท็ก
                </span>
              </div>

              {meta.predefinedTags.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {meta.predefinedTags.map((tag) => {
                    const norm = normalizeTag(tag) ?? tag;
                    return (
                      <Chip
                        key={tag}
                        selected={tags.includes(norm)}
                        disabled={submitting}
                        onClick={() => togglePredefinedTag(tag)}
                      >
                        #{norm}
                      </Chip>
                    );
                  })}
                </div>
              ) : null}

              {tags.length > 0 ? (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {tags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex h-8 items-center gap-1 rounded-full bg-primary-soft px-3 text-[13px] font-medium text-primary md:h-9 md:text-[15px] md:leading-[22px]"
                    >
                      <span>#{tag}</span>
                      <button
                        type="button"
                        onClick={() => setTags((prev) => prev.filter((t) => t !== tag))}
                        aria-label={`ลบแท็ก ${tag}`}
                        className="hover:text-danger cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </span>
                  ))}
                </div>
              ) : null}

              <div className="flex gap-2">
                <input
                  type="text"
                  value={customTag}
                  disabled={submitting || tags.length >= LIMITS.tagsPerListing}
                  onChange={(e) => setCustomTag(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addCustomTag();
                    }
                  }}
                  placeholder="เพิ่มแท็กเอง เช่น ส่งต่อหอพุดตาน"
                  aria-label="เพิ่มแท็กเอง"
                  className="h-11 flex-1 rounded-[12px] border border-border bg-surface px-3.5 text-[14px] text-text placeholder:text-text-subtle focus:border-primary focus:outline-none disabled:bg-surface-muted disabled:opacity-60 md:text-[15px] md:leading-[24px]"
                />
                <Button
                  variant="secondary"
                  size="sm"
                  className="h-11 px-4"
                  disabled={submitting || !customTag.trim() || tags.length >= LIMITS.tagsPerListing}
                  onClick={addCustomTag}
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>เพิ่ม</span>
                </Button>
              </div>
              {fieldErrors.tags ? (
                <p role="alert" className="text-[13px] leading-[20px] text-danger md:text-[15px] md:leading-[22px]">
                  {fieldErrors.tags}
                </p>
              ) : null}
            </div>
          </section>

          {/* Section 3: Contact links */}
          <section
            id="field-contactLinks"
            className="flex flex-col gap-4 rounded-[16px] border border-border bg-surface p-5"
          >
            <div>
              <h2 className="text-[16px] leading-[24px] font-semibold text-text md:text-[17px] md:leading-[26px]">
                ช่องทางติดต่อ <span className="text-danger">*</span>
              </h2>
              <p className="mt-0.5 text-[13px] leading-[20px] text-text-muted md:text-[15px] md:leading-[22px]">
                {mode === "create" && hasSavedContacts
                  ? "กรอกจากช่องทางที่บันทึกไว้ · แสดงเฉพาะสมาชิกที่กดดูและจะถูกลบเมื่อประกาศสิ้นสุด"
                  : "ใส่อย่างน้อย 1 ช่องทาง แสดงเฉพาะสมาชิกที่กดดูและจะถูกลบเมื่อประกาศสิ้นสุด"}
              </p>
            </div>

            {fieldErrors.contactLinks ? (
              <p role="alert" className="text-[13px] leading-[20px] text-danger md:text-[15px] md:leading-[22px]">
                {fieldErrors.contactLinks}
              </p>
            ) : null}

            <div id="field-line">
              <TextField
                id="input-line"
                label="LINE"
                value={line}
                onChange={(e) => {
                  setLine(e.target.value);
                  setFieldErrors((prev) => ({
                    ...prev,
                    contactLinks: undefined,
                    line: undefined,
                  }));
                }}
                placeholder="LINE ID หรือ https://line.me/ti/p/~..."
                error={fieldErrors.line}
                disabled={submitting}
              />
            </div>

            <div id="field-instagram">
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
                placeholder="@username หรือ https://instagram.com/..."
                error={fieldErrors.instagram}
                disabled={submitting}
              />
            </div>

            <div id="field-facebook">
              <TextField
                id="input-facebook"
                label="Facebook"
                value={facebook}
                onChange={(e) => {
                  setFacebook(e.target.value);
                  setFieldErrors((prev) => ({
                    ...prev,
                    contactLinks: undefined,
                    facebook: undefined,
                  }));
                }}
                placeholder="https://facebook.com/... หรือ https://m.me/..."
                error={fieldErrors.facebook}
                disabled={submitting}
              />
            </div>

            {showSaveContactsCheckbox ? (
              <Checkbox
                id="save-contacts-default"
                checked={saveContactsAsDefault}
                onChange={setSaveContactsAsDefault}
                disabled={submitting}
                label={
                  hasSavedContacts
                    ? "อัปเดตช่องทางที่บันทึกไว้ด้วย"
                    : "จำช่องทางติดต่อนี้ไว้ใช้ครั้งหน้า"
                }
                description="ระบบจะเก็บไว้เฉพาะบัญชีของคุณเพื่อช่วยกรอกในครั้งต่อไป และลบออกได้ทุกเมื่อ"
              />
            ) : null}
          </section>

          {/* Section 4: Visibility ack (create only) & Submit */}
          <section className="flex flex-col gap-4 rounded-[16px] border border-border bg-surface p-5">
            {mode === "create" ? (
              <div id="field-contactVisibilityAck">
                <Checkbox
                  id="contact-visibility-ack"
                  checked={contactVisibilityAck}
                  onChange={(checked) => {
                    setContactVisibilityAck(checked);
                    if (checked) {
                      setFieldErrors((prev) => ({
                        ...prev,
                        contactVisibilityAck: undefined,
                      }));
                    }
                  }}
                  disabled={submitting}
                  error={fieldErrors.contactVisibilityAck}
                  label="รับทราบว่าสมาชิกที่เข้าสู่ระบบสามารถกดดูช่องทางติดต่อนี้ได้ตลอดระยะเวลาที่ประกาศแสดงอยู่"
                />
              </div>
            ) : null}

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
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => router.refresh()}
                  >
                    รีเฟรช
                  </Button>
                ) : null}
              </div>
            ) : null}

            <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
              <Button
                variant="secondary"
                size="lg"
                disabled={submitting}
                onClick={() => {
                  clearListingDraft(draftKey);
                  router.push("/me/listings");
                }}
              >
                ยกเลิก
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="lg"
                loading={submitting}
                disabled={isOffline}
              >
                {mode === "edit" ? "บันทึกการแก้ไข" : "ลงประกาศ"}
              </Button>
            </div>
          </section>
        </form>
      </div>

      {/* Publishing lock modal (Figma 4.12 — no fake progress steps) */}
      <Dialog open={submitting} onClose={() => {}} dismissible={false} maxWidthClass="max-w-[340px]">
        <div className="flex flex-col items-center py-4 text-center">
          <Loader2 className="h-9 w-9 animate-spin text-primary" aria-hidden="true" />
          <p className="mt-4 text-[17px] leading-[26px] font-semibold text-text">
            {mode === "edit" ? "กำลังบันทึกการแก้ไข…" : "กำลังลงประกาศ…"}
          </p>
          <p className="mt-1 text-[13px] leading-[20px] text-text-muted md:text-[15px] md:leading-[22px]">
            กรุณารอสักครู่ ระบบกำลังตรวจสอบและจัดเตรียมรูปสินค้า
          </p>
        </div>
      </Dialog>

      {/* Session expired sheet (Figma 3.6 — preserves sessionStorage draft) */}
      <Sheet
        open={sessionExpiredOpen}
        onClose={() => setSessionExpiredOpen(false)}
        title="เซสชันหมดอายุ"
      >
        <div className="flex flex-col gap-4 pb-2">
          <p className="text-[14px] leading-[22px] text-text-muted md:text-[15px] md:leading-[24px]">
            ข้อมูลและรูปที่คุณกรอกไว้ยังอยู่ในแท็บนี้ เข้าสู่ระบบด้วยบัญชีเดิมอีกครั้งเพื่อลงประกาศต่อได้ทันที
          </p>
          <GoogleSignInButton
            href={`/api/auth/google/start?next=${encodeURIComponent(returnPath)}`}
          />
        </div>
      </Sheet>
    </>
  );
}
