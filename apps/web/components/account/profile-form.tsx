"use client";

import {
  cleanSingleLine,
  codePointLength,
  customNameOf,
  LIMITS,
  normalizeContactLinks,
  type MeResponse,
  type MetaResponse,
  type Profile,
  type ProfileUpdateRequest,
} from "@chula-marketplace/shared";
import {
  AlertTriangle,
  BadgeCheck,
  Camera,
  Info,
  RefreshCw,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState, type ChangeEvent } from "react";
import {
  removeAvatarAction,
  setAvatarAction,
  updateProfileAction,
} from "@/app/me/profile/actions";
import { discardUploadAction, requestUploadSlotsAction } from "@/app/sell/actions";
import { useSiteStatus } from "@/components/layout/status-provider";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Select, type SelectOption } from "@/components/ui/select";
import { TextField } from "@/components/ui/text-field";
import { useToast } from "@/components/ui/toast";
import {
  customNameErrorCopy,
  PHOTO_UPLOAD_COPY,
  profileErrorCopy,
  SELL_FIELD_COPY,
} from "@/lib/copy/errors";
import { maskEmail } from "@/lib/format";
import { clearHeaderProfile, setHeaderProfile } from "@/lib/header-profile";
import { uploadBlobToPresignedPost } from "@/lib/prepare-image";
import { ignoreActionRejection, isNextControlFlowError, runSafeAction } from "@/lib/safe-action";
import { AvatarCropper } from "./avatar-cropper";

type PendingAvatarState =
  | { kind: "set"; blob: Blob; contentType: "image/webp" | "image/jpeg"; previewUrl: string }
  | { kind: "remove" }
  | null;

type ProfileFieldErrors = Partial<
  Record<"customName" | "dormBuildingId" | "line" | "instagram" | "facebook", string>
>;

function SellerPreviewCard({
  avatarUrl,
  displayName,
  isChulaVerified,
}: {
  avatarUrl: string | null;
  displayName: string;
  isChulaVerified: boolean;
}) {
  return (
    <div className="flex flex-col gap-2 rounded-[12px] bg-surface-muted p-3">
      <p className="text-[12px] leading-[18px] text-text-muted md:text-[15px] md:leading-[22px]">
        ผู้ซื้อจะเห็นในหน้าประกาศ
      </p>
      <div className="flex items-center gap-3 rounded-[12px] border border-border bg-surface px-3.5 py-3">
        <Avatar src={avatarUrl} name={displayName} size={44} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] leading-[24px] font-medium text-text">{displayName}</p>
          {isChulaVerified ? (
            <p className="mt-0.5 inline-flex items-center gap-1 text-[12px] leading-[18px] text-primary md:text-[15px] md:leading-[22px]">
              <BadgeCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>นิสิตจุฬาฯ ยืนยันแล้ว</span>
            </p>
          ) : (
            <p className="mt-0.5 text-[12px] leading-[18px] text-text-muted md:text-[15px] md:leading-[22px]">
              สมาชิกตลาดหอ
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

const CARD = "flex flex-col rounded-[16px] border border-border bg-surface p-4 md:p-5";
const CARD_TITLE = "text-[15px] leading-[24px] font-medium text-text";
const CARD_SUBTITLE = "mt-0.5 text-[12px] leading-[18px] text-text-muted md:text-[15px] md:leading-[22px]";
const SMALL_TEXT = "text-[12px] leading-[18px] md:text-[15px] md:leading-[22px]";

export function ProfileForm({
  me,
  meta,
}: {
  me: MeResponse;
  meta: MetaResponse;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const { isOffline } = useSiteStatus();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const customNameId = useId();
  const dormSelectId = useId();
  const lineId = useId();
  const instagramId = useId();
  const facebookId = useId();

  const [serverProfile, setServerProfile] = useState<Profile>(me.profile);
  const [customName, setCustomName] = useState(me.profile.customName ?? "");
  const [defaultDormId, setDefaultDormId] = useState(
    me.profile.defaultDormBuildingId ? String(me.profile.defaultDormBuildingId) : "",
  );
  const [line, setLine] = useState(me.profile.defaultContactLinks?.line ?? "");
  const [instagram, setInstagram] = useState(me.profile.defaultContactLinks?.instagram ?? "");
  const [facebook, setFacebook] = useState(me.profile.defaultContactLinks?.facebook ?? "");

  const [cropFile, setCropFile] = useState<File | null>(null);
  const [pendingAvatar, setPendingAvatar] = useState<PendingAvatarState>(null);
  const [fieldErrors, setFieldErrors] = useState<ProfileFieldErrors>({});
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [clearContactsOpen, setClearContactsOpen] = useState(false);
  const [clearingContacts, setClearingContacts] = useState(false);

  // Clean up object URLs on replacement or unmount
  const pendingPreviewUrl = pendingAvatar?.kind === "set" ? pendingAvatar.previewUrl : null;
  useEffect(() => {
    return () => {
      if (pendingPreviewUrl) {
        URL.revokeObjectURL(pendingPreviewUrl);
      }
    };
  }, [pendingPreviewUrl]);

  const dormOptions: SelectOption[] = useMemo(
    () => [
      { value: "", label: "ไม่ระบุตึก" },
      ...meta.dormBuildings.map((d) => ({ value: String(d.id), label: d.nameTh })),
    ],
    [meta.dormBuildings],
  );

  const displayedAvatarUrl =
    pendingAvatar?.kind === "set"
      ? pendingAvatar.previewUrl
      : pendingAvatar?.kind === "remove"
        ? null
        : serverProfile.avatarUrl;

  const customNameCheck = customNameOf(customName);
  const customNameError = !customNameCheck.ok
    ? customNameErrorCopy(customNameCheck.reason, customName)
    : fieldErrors.customName;

  const customNameCount = codePointLength(customName.normalize("NFC").trim());
  const previewName =
    (customNameCheck.ok && customNameCheck.value) ||
    serverProfile.publicName ||
    "สมาชิกตลาดหอ";

  const hasSavedOrTypedContacts = Boolean(
    line.trim() ||
      instagram.trim() ||
      facebook.trim() ||
      serverProfile.defaultContactLinks?.line ||
      serverProfile.defaultContactLinks?.instagram ||
      serverProfile.defaultContactLinks?.facebook,
  );

  const isDirty = useMemo(() => {
    if (pendingAvatar !== null) return true;
    const normName = customNameCheck.ok ? customNameCheck.value : customName;
    if ((normName ?? null) !== (serverProfile.customName ?? null)) return true;
    const normDorm = defaultDormId ? Number.parseInt(defaultDormId, 10) : null;
    if (normDorm !== (serverProfile.defaultDormBuildingId ?? null)) return true;
    if (cleanSingleLine(line) !== (serverProfile.defaultContactLinks?.line ?? "")) return true;
    if (cleanSingleLine(instagram) !== (serverProfile.defaultContactLinks?.instagram ?? ""))
      return true;
    if (cleanSingleLine(facebook) !== (serverProfile.defaultContactLinks?.facebook ?? ""))
      return true;
    return false;
  }, [
    pendingAvatar,
    customNameCheck,
    customName,
    serverProfile,
    defaultDormId,
    line,
    instagram,
    facebook,
  ]);

  function handleFilePicked(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.type && !["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setBannerError(PHOTO_UPLOAD_COPY.unsupportedFormat);
      return;
    }
    setBannerError(null);
    setCropFile(file);
  }

  function handleCancel() {
    if (isDirty) {
      setCustomName(serverProfile.customName ?? "");
      setDefaultDormId(
        serverProfile.defaultDormBuildingId ? String(serverProfile.defaultDormBuildingId) : "",
      );
      setLine(serverProfile.defaultContactLinks?.line ?? "");
      setInstagram(serverProfile.defaultContactLinks?.instagram ?? "");
      setFacebook(serverProfile.defaultContactLinks?.facebook ?? "");
      setPendingAvatar(null);
      setFieldErrors({});
      setBannerError(null);
      return;
    }
    router.push("/me");
  }

  async function handleConfirmClearContacts() {
    setLine("");
    setInstagram("");
    setFacebook("");
    setFieldErrors((prev) => ({
      ...prev,
      line: undefined,
      instagram: undefined,
      facebook: undefined,
    }));

    const hadServerContacts = Boolean(
      serverProfile.defaultContactLinks?.line ||
        serverProfile.defaultContactLinks?.instagram ||
        serverProfile.defaultContactLinks?.facebook,
    );

    if (!hadServerContacts) {
      setClearContactsOpen(false);
      return;
    }

    if (isOffline) {
      setClearContactsOpen(false);
      setBannerError(profileErrorCopy("OFFLINE"));
      return;
    }

    function handleAuthFailure(code: string): boolean {
      if (code === "UNAUTHENTICATED") {
        clearHeaderProfile();
        router.push("/login?error=UNAUTHENTICATED&next=%2Fme%2Fprofile");
        return true;
      }
      if (code === "POLICY_ACK_REQUIRED") {
        router.push("/welcome?next=%2Fme%2Fprofile");
        return true;
      }
      return false;
    }

    setClearingContacts(true);
    const res = await runSafeAction(() => updateProfileAction({ defaultContactLinks: null }));
    setClearingContacts(false);
    setClearContactsOpen(false);

    if (res.ok) {
      setServerProfile(res.data.profile);
      showToast("ลบช่องทางติดต่อที่บันทึกไว้แล้ว");
      router.refresh();
    } else if (!handleAuthFailure(res.code)) {
      setBannerError(profileErrorCopy(res.code, res.retryAfterSec));
    }
  }

  function handleProfileAuthFailure(code: string): boolean {
    if (code === "UNAUTHENTICATED") {
      clearHeaderProfile();
      router.push("/login?error=UNAUTHENTICATED&next=%2Fme%2Fprofile");
      return true;
    }
    if (code === "POLICY_ACK_REQUIRED") {
      router.push("/welcome?next=%2Fme%2Fprofile");
      return true;
    }
    return false;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;

    if (isOffline) {
      setBannerError(profileErrorCopy("OFFLINE"));
      return;
    }

    setBannerError(null);
    const nextErrors: ProfileFieldErrors = {};

    const nameResult = customNameOf(customName);
    if (!nameResult.ok) {
      nextErrors.customName = customNameErrorCopy(nameResult.reason, customName);
    }

    const anyContact =
      cleanSingleLine(line) !== "" ||
      cleanSingleLine(instagram) !== "" ||
      cleanSingleLine(facebook) !== "";

    let nextContactLinks: ProfileUpdateRequest["defaultContactLinks"] = null;
    if (anyContact) {
      const check = normalizeContactLinks({ line, instagram, facebook });
      if (!check.ok) {
        if (check.fields["contactLinks.line"]) nextErrors.line = SELL_FIELD_COPY.line;
        if (check.fields["contactLinks.instagram"])
          nextErrors.instagram = SELL_FIELD_COPY.instagram;
        if (check.fields["contactLinks.facebook"]) nextErrors.facebook = SELL_FIELD_COPY.facebook;
      } else {
        nextContactLinks = check.value;
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setSaving(true);

    try {
      let currentProfile = serverProfile;

      // 1. Apply pending avatar mutation first
      if (pendingAvatar?.kind === "set") {
        const slotRes = await requestUploadSlotsAction({
          files: [{ contentType: pendingAvatar.contentType, size: pendingAvatar.blob.size }],
        });
        if (!slotRes.ok) {
          if (handleProfileAuthFailure(slotRes.code)) {
            return;
          }
          setBannerError(profileErrorCopy(slotRes.code, slotRes.retryAfterSec));
          return;
        }
        const slot = slotRes.slots[0];
        if (!slot) {
          setBannerError(profileErrorCopy("UNKNOWN"));
          return;
        }
        try {
          await uploadBlobToPresignedPost(slot, pendingAvatar.blob, pendingAvatar.contentType);
        } catch {
          ignoreActionRejection(discardUploadAction(slot.uploadId));
          setBannerError(profileErrorCopy("OFFLINE"));
          return;
        }
        const avatarRes = await setAvatarAction(slot.uploadId);
        if (!avatarRes.ok) {
          ignoreActionRejection(discardUploadAction(slot.uploadId));
          if (handleProfileAuthFailure(avatarRes.code)) {
            return;
          }
          setBannerError(profileErrorCopy(avatarRes.code, avatarRes.retryAfterSec));
          return;
        }
        currentProfile = avatarRes.data.profile;
        setServerProfile(currentProfile);
        setPendingAvatar(null);
      } else if (pendingAvatar?.kind === "remove") {
        const removeRes = await removeAvatarAction();
        if (!removeRes.ok) {
          if (handleProfileAuthFailure(removeRes.code)) {
            return;
          }
          setBannerError(profileErrorCopy(removeRes.code, removeRes.retryAfterSec));
          return;
        }
        currentProfile = removeRes.data.profile;
        setServerProfile(currentProfile);
        setPendingAvatar(null);
      }

      // 2. Patch changed profile fields
      const patch: ProfileUpdateRequest = {};
      const parsedDorm = defaultDormId ? Number.parseInt(defaultDormId, 10) : null;
      const targetCustomName = nameResult.ok ? nameResult.value : null;

      if (targetCustomName !== (currentProfile.customName ?? null)) {
        patch.customName = targetCustomName;
      }
      if (parsedDorm !== (currentProfile.defaultDormBuildingId ?? null)) {
        patch.defaultDormBuildingId = parsedDorm;
      }

      const contactsChanged =
        (nextContactLinks?.line ?? undefined) !== (currentProfile.defaultContactLinks?.line ?? undefined) ||
        (nextContactLinks?.instagram ?? undefined) !==
          (currentProfile.defaultContactLinks?.instagram ?? undefined) ||
        (nextContactLinks?.facebook ?? undefined) !==
          (currentProfile.defaultContactLinks?.facebook ?? undefined) ||
        (nextContactLinks === null && currentProfile.defaultContactLinks !== null);

      if (contactsChanged) {
        patch.defaultContactLinks = nextContactLinks;
      }

      if (Object.keys(patch).length > 0) {
        const updateRes = await updateProfileAction(patch);
        if (!updateRes.ok) {
          if (handleProfileAuthFailure(updateRes.code)) {
            return;
          }
          if (updateRes.fields) {
            const mapped: ProfileFieldErrors = {};
            if (updateRes.fields.customName) {
              mapped.customName = customNameErrorCopy(
                updateRes.fields.customName === "LENGTH" ? "LENGTH" : "CONTACT_INFO",
                customName,
              );
            }
            if (updateRes.fields.defaultDormBuildingId) {
              mapped.dormBuildingId = SELL_FIELD_COPY.dormBuildingId;
            }
            if (
              updateRes.fields["defaultContactLinks.line"] ||
              updateRes.fields["contactLinks.line"]
            ) {
              mapped.line = SELL_FIELD_COPY.line;
            }
            if (
              updateRes.fields["defaultContactLinks.instagram"] ||
              updateRes.fields["contactLinks.instagram"]
            ) {
              mapped.instagram = SELL_FIELD_COPY.instagram;
            }
            if (
              updateRes.fields["defaultContactLinks.facebook"] ||
              updateRes.fields["contactLinks.facebook"]
            ) {
              mapped.facebook = SELL_FIELD_COPY.facebook;
            }
            setFieldErrors(mapped);
          }
          setBannerError(profileErrorCopy(updateRes.code, updateRes.retryAfterSec));
          return;
        }
        currentProfile = updateRes.data.profile;
        setServerProfile(currentProfile);
        setCustomName(currentProfile.customName ?? "");
        setDefaultDormId(
          currentProfile.defaultDormBuildingId
            ? String(currentProfile.defaultDormBuildingId)
            : "",
        );
        setLine(currentProfile.defaultContactLinks?.line ?? "");
        setInstagram(currentProfile.defaultContactLinks?.instagram ?? "");
        setFacebook(currentProfile.defaultContactLinks?.facebook ?? "");
      }

      setHeaderProfile({
        avatarUrl: currentProfile.avatarUrl,
        displayName: currentProfile.customName ?? currentProfile.publicName ?? null,
      });
      showToast("บันทึกโปรไฟล์แล้ว");
      router.refresh();
    } catch (err) {
      if (isNextControlFlowError(err)) throw err;
      setBannerError(profileErrorCopy("OFFLINE"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4 md:gap-5" noValidate>
        <div className="hidden md:block">
          <h1 className="text-[26px] leading-[36px] font-bold text-text">แก้ไขโปรไฟล์</h1>
          <p className="mt-1 text-[15px] leading-[22px] text-text-muted">
            รูปโปรไฟล์ ชื่อที่แสดงในประกาศ และหอที่เลือกไว้ตอนลงขาย
          </p>
        </div>

        {bannerError ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-[14px] bg-danger-soft px-4 py-3 text-[14px] leading-[20px] text-danger md:text-[15px] md:leading-[22px]"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>{bannerError}</p>
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start lg:gap-8">
          {/* Left column: form sections */}
          <div className="flex flex-col gap-4">
            {/* 1. Public seller profile */}
            <section className={`${CARD} gap-3.5`}>
              <div>
                <h2 className={CARD_TITLE}>โปรไฟล์ที่ผู้ซื้อเห็น</h2>
                <p className={CARD_SUBTITLE}>แสดงในหน้าประกาศของคุณ ไม่แสดงในผลการค้นหา</p>
              </div>

              {/* Avatar editor row */}
              <div className="flex items-center gap-4">
                <div className="relative shrink-0">
                  <Avatar
                    src={displayedAvatarUrl}
                    name={previewName}
                    size={72}
                    className="md:h-[88px]! md:w-[88px]! md:text-[37px]!"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    aria-label="เลือกรูปโปรไฟล์ใหม่"
                    className="absolute -right-0.5 -bottom-0.5 inline-flex h-7 w-7 items-center justify-center rounded-full border-2 border-surface bg-primary text-white hover:bg-primary-hover cursor-pointer"
                  >
                    <Camera className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={saving}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      เปลี่ยนรูป
                    </Button>
                    {displayedAvatarUrl ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={saving}
                        onClick={() => setPendingAvatar({ kind: "remove" })}
                      >
                        ลบรูป
                      </Button>
                    ) : null}
                  </div>
                  <p className={`${SMALL_TEXT} text-text-muted`}>
                    JPG, PNG หรือ WebP · รูปใหญ่ระบบย่อให้เอง
                  </p>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleFilePicked}
                  className="hidden"
                />
              </div>

              {/* Custom display name */}
              <TextField
                id={customNameId}
                label="ชื่อที่แสดง"
                placeholder={serverProfile.publicName ?? "ตั้งชื่อที่แสดงในประกาศ"}
                value={customName}
                onChange={(e) => {
                  setCustomName(e.target.value);
                  setFieldErrors((prev) => ({ ...prev, customName: undefined }));
                }}
                helperText="ห้ามใส่เบอร์โทร ไอดีไลน์ หรือลิงก์ ช่องทางติดต่อให้ใส่ในประกาศ"
                error={customNameError}
              />

              <div className="flex items-center justify-between gap-3">
                {serverProfile.publicName ? (
                  <button
                    type="button"
                    onClick={() => {
                      setCustomName("");
                      setFieldErrors((prev) => ({ ...prev, customName: undefined }));
                    }}
                    className="inline-flex min-w-0 items-center gap-1.5 text-left text-[13px] leading-[18px] font-medium text-primary hover:underline cursor-pointer md:text-[15px] md:leading-[22px]"
                  >
                    <RefreshCw className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>ใช้ชื่อจาก Google: {serverProfile.publicName}</span>
                  </button>
                ) : (
                  <span />
                )}
                <span
                  data-testid="custom-name-counter"
                  className={`${SMALL_TEXT} shrink-0 ${customNameCheck.ok ? "text-text-subtle" : "text-danger"}`}
                >
                  {customNameCount}/{LIMITS.customNameMaxChars}
                </span>
              </div>

              {/* Anti-PII profile rule warning */}
              <div className={`flex items-start gap-2 rounded-[10px] bg-warning-soft px-3 py-2.5 text-text ${SMALL_TEXT}`}>
                <AlertTriangle className="mt-px h-4 w-4 shrink-0 text-warning md:mt-[3px]" aria-hidden="true" />
                <p>
                  ห้ามใช้ชื่อหรือรูปที่มี QR code เบอร์โทร หรือช่องทางติดต่อ
                  ผู้ดูแลอาจรีเซ็ตโปรไฟล์ที่ผิดข้อกำหนด
                </p>
              </div>

              {/* Inline preview below the desktop layout; hidden while the name is rejected */}
              {customNameError ? null : (
                <div className="lg:hidden">
                  <SellerPreviewCard
                    avatarUrl={displayedAvatarUrl}
                    displayName={previewName}
                    isChulaVerified={serverProfile.isChulaVerified}
                  />
                </div>
              )}
            </section>

            {/* 2. Default dorm */}
            <section className={`${CARD} gap-3`}>
              <h2 className={CARD_TITLE}>ค่าเริ่มต้นตอนลงขาย</h2>
              <Select
                id={dormSelectId}
                label="หอพักของฉัน (ไม่บังคับ)"
                placeholder="ไม่ระบุตึก"
                value={defaultDormId}
                onChange={(val) => {
                  setDefaultDormId(val);
                  setFieldErrors((prev) => ({ ...prev, dormBuildingId: undefined }));
                }}
                options={dormOptions}
                helperText="เลือกหอให้อัตโนมัติตอนลงขาย เปลี่ยนได้ในแต่ละประกาศ"
                error={fieldErrors.dormBuildingId}
                sheetTitle="เลือกหอพักเริ่มต้น"
              />
            </section>

            {/* 3. Saved contacts */}
            <section className={`${CARD} gap-3`}>
              <div>
                <h2 className={CARD_TITLE}>ช่องทางติดต่อที่บันทึกไว้</h2>
                <p className={CARD_SUBTITLE}>ใช้กรอกฟอร์มลงขายให้อัตโนมัติ ไม่แสดงต่อผู้อื่น</p>
              </div>

              <TextField
                id={lineId}
                label="LINE ID"
                placeholder="เช่น nat.champa หรือ https://line.me/ti/p/~nat.champa"
                value={line}
                onChange={(e) => {
                  setLine(e.target.value);
                  setFieldErrors((prev) => ({ ...prev, line: undefined }));
                }}
                error={fieldErrors.line}
              />

              <TextField
                id={instagramId}
                label="Instagram"
                placeholder="เช่น @nat.sells หรือ https://www.instagram.com/nat.sells/"
                value={instagram}
                onChange={(e) => {
                  setInstagram(e.target.value);
                  setFieldErrors((prev) => ({ ...prev, instagram: undefined }));
                }}
                error={fieldErrors.instagram}
              />

              <TextField
                id={facebookId}
                label="Facebook (ลิงก์โปรไฟล์)"
                placeholder="https://facebook.com/..."
                value={facebook}
                onChange={(e) => {
                  setFacebook(e.target.value);
                  setFieldErrors((prev) => ({ ...prev, facebook: undefined }));
                }}
                error={fieldErrors.facebook}
              />

              <div className="flex flex-col items-start gap-2 md:flex-row md:items-center md:justify-between md:gap-3">
                <span className={`${SMALL_TEXT} text-text-muted`}>
                  การเปลี่ยนแปลงไม่กระทบประกาศที่ลงไปแล้ว
                </span>
                {hasSavedOrTypedContacts ? (
                  <button
                    type="button"
                    onClick={() => setClearContactsOpen(true)}
                    className="shrink-0 text-[13px] leading-[18px] font-medium text-danger hover:underline cursor-pointer md:text-[15px] md:leading-[22px]"
                  >
                    ลบช่องทางที่บันทึกไว้
                  </button>
                ) : null}
              </div>
            </section>

            {/* 4. Read-only Google account card */}
            <section className={`${CARD} gap-2.5`}>
              <div>
                <h2 className={CARD_TITLE}>ข้อมูลจากบัญชี Google</h2>
                <p className={CARD_SUBTITLE}>เห็นเฉพาะคุณ</p>
              </div>

              <dl className="grid grid-cols-[96px_minmax(0,1fr)] gap-x-3 gap-y-2.5 text-[13px] leading-[20px] md:text-[15px] md:leading-[22px]">
                <dt className="text-text-muted">ชื่อ-นามสกุล</dt>
                <dd className="text-text">{me.displayName ?? serverProfile.publicName ?? "—"}</dd>

                <dt className="text-text-muted">อีเมล</dt>
                <dd className="break-all text-text">{maskEmail(me.email)}</dd>

                <dt className="text-text-muted">สถานะ</dt>
                <dd>
                  {serverProfile.isChulaVerified ? (
                    <span className={`inline-flex items-center gap-1 text-primary ${SMALL_TEXT}`}>
                      <BadgeCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>นิสิตจุฬาฯ ยืนยันแล้ว</span>
                    </span>
                  ) : (
                    <span className="text-text-muted">สมาชิกตลาดหอ</span>
                  )}
                </dd>
              </dl>

              <p className={`${SMALL_TEXT} text-text-muted`}>
                เปลี่ยนชื่อจริงได้ที่บัญชี Google ระบบจะอัปเดตเมื่อเข้าสู่ระบบครั้งถัดไป
              </p>
            </section>

            {/* Desktop form actions */}
            <div className="hidden items-center justify-end gap-2.5 md:flex">
              <Button variant="secondary" size="lg" disabled={saving} onClick={handleCancel}>
                ยกเลิก
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="lg"
                loading={saving}
                disabled={isOffline || !customNameCheck.ok || !isDirty}
              >
                บันทึก
              </Button>
            </div>
          </div>

          {/* Right sticky preview column (desktop >= lg) */}
          <aside className="hidden lg:sticky lg:top-24 lg:flex lg:flex-col lg:gap-3">
            <div className="flex flex-col gap-3 rounded-[16px] border border-border bg-surface p-5">
              <div>
                <h2 className={CARD_TITLE}>ตัวอย่าง</h2>
                <p className={CARD_SUBTITLE}>
                  {isDirty ? "อัปเดตตามที่แก้ ยังไม่บันทึก" : "ข้อมูลที่ผู้ซื้อเห็นในขณะนี้"}
                </p>
              </div>
              <SellerPreviewCard
                avatarUrl={displayedAvatarUrl}
                displayName={previewName}
                isChulaVerified={serverProfile.isChulaVerified}
              />
            </div>

            <div className="flex items-start gap-2 rounded-[12px] bg-info-soft p-3 text-[15px] leading-[22px] text-text">
              <Info className="mt-0.5 h-[18px] w-[18px] shrink-0 text-info" aria-hidden="true" />
              <p>บันทึกแล้ว ประกาศที่เปิดอยู่ทุกรายการ จะแสดงชื่อและรูปใหม่ทันที</p>
            </div>
          </aside>
        </div>

        {/* Mobile sticky save bar */}
        <div className="sticky bottom-0 z-20 -mx-4 border-t border-border bg-surface px-4 pt-3 pb-[max(1.75rem,env(safe-area-inset-bottom))] md:hidden">
          <Button
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            loading={saving}
            disabled={isOffline || !customNameCheck.ok || !isDirty}
          >
            บันทึก
          </Button>
        </div>
      </form>

      <AvatarCropper
        file={cropFile}
        onCancel={() => setCropFile(null)}
        onPickAnother={(next) => setCropFile(next)}
        onConfirm={(cropped) => {
          setPendingAvatar({
            kind: "set",
            blob: cropped.blob,
            contentType: cropped.contentType,
            previewUrl: cropped.previewUrl,
          });
          setCropFile(null);
        }}
      />

      <ConfirmDialog
        open={clearContactsOpen}
        onClose={() => setClearContactsOpen(false)}
        onConfirm={() => void handleConfirmClearContacts()}
        title="ลบช่องทางติดต่อที่บันทึกไว้?"
        description="ประกาศที่ลงไปแล้วไม่เปลี่ยน คุณยังกรอกช่องทางใหม่ได้ทุกครั้งที่ลงขาย"
        confirmLabel="ลบช่องทาง"
        loading={clearingContacts}
      />
    </>
  );
}
