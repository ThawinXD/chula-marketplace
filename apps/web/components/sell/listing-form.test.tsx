import {
  LIMITS,
  type MetaResponse,
  type Profile,
  type SellerItem,
} from "@chula-marketplace/shared";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ListingForm } from "./listing-form";

const {
  showToast,
  routerPush,
  publishListingMock,
  requestUploadSlotsMock,
  discardUploadMock,
  editListingMock,
  prepareImageMock,
  uploadBlobMock,
} = vi.hoisted(() => ({
  showToast: vi.fn(),
  routerPush: vi.fn(),
  publishListingMock: vi.fn(),
  requestUploadSlotsMock: vi.fn(),
  discardUploadMock: vi.fn(async () => {}),
  editListingMock: vi.fn(),
  prepareImageMock: vi.fn(),
  uploadBlobMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: routerPush, refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode; [key: string]: unknown }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/components/layout/status-provider", () => ({
  useSiteStatus: () => ({ mode: "normal", isOffline: false, announcement: null }),
}));
vi.mock("@/components/layout/banner-placement", () => ({
  MobileBannerSlot: () => null,
}));
vi.mock("@/components/ui/toast", () => ({
  useToast: () => ({ showToast }),
}));
vi.mock("@/components/ui/listing-image", () => ({
  ListingImage: ({ alt }: { alt: string }) => <span role="img" aria-label={alt} />,
}));
vi.mock("@/app/sell/actions", () => ({
  publishListingAction: publishListingMock,
  requestUploadSlotsAction: requestUploadSlotsMock,
  discardUploadAction: discardUploadMock,
}));
vi.mock("@/lib/prepare-image", async () => {
  const actual = await vi.importActual<typeof import("@/lib/prepare-image")>("@/lib/prepare-image");
  return {
    ...actual,
    prepareImageFile: prepareImageMock,
    uploadBlobToPresignedPost: uploadBlobMock,
  };
});
vi.mock("@/app/items/[id]/edit/actions", () => ({
  editListingAction: editListingMock,
}));

const NOW = "2026-12-16T00:00:00.000Z";
const hoursFromNow = (h: number) => new Date(Date.parse(NOW) + h * 3_600_000).toISOString();

function lookup(id: number, nameTh: string) {
  return { id, slug: `s${id}`, nameTh, shortNameTh: nameTh, nameEn: `n${id}` };
}

const meta = {
  categories: [lookup(1, "เครื่องใช้ไฟฟ้า"), lookup(2, "หนังสือ")],
  dormBuildings: [lookup(10, "ตึกจำปา"), lookup(11, "ตึกพุดตาน")],
  predefinedTags: ["ของใช้หอ"],
  limits: { ...LIMITS, maxActiveListings: 5 },
  policyVersions: { tos: "1", privacy: "1" },
} as MetaResponse;

const profile: Profile = {
  publicName: "นัท",
  customName: null,
  avatarUrl: null,
  defaultDormBuildingId: 10,
  defaultContactLinks: null,
  isChulaVerified: true,
};

const existingItem: SellerItem = {
  id: "11111111-1111-4111-8111-111111111111",
  title: "พัดลมตั้งพื้น 16 นิ้ว",
  priceThb: 320,
  categoryId: 1,
  dormBuildingId: 10,
  coverImageBaseUrl: "http://img.localhost/items/x/y",
  sellerVerified: true,
  publishedAt: hoursFromNow(-2),
  description: "",
  tags: ["พัดลม"],
  expiresAt: hoursFromNow(13 * 24),
  images: [{ id: "img-1", baseUrl: "http://img.localhost/items/x/img-1", width: 800, height: 800 }],
  sellerName: null,
  sellerAvatarUrl: null,
  status: "ACTIVE",
  phase: "LIVE",
  contactLinks: { line: "nat.champa" },
  renewCount: 0,
  graceEndsAt: null,
  endedAt: null,
  removalReason: null,
};

function renderCreate(overrides: Partial<Profile> = {}) {
  return render(
    <ListingForm
      mode="create"
      userId="u1"
      meta={meta}
      profile={{ ...profile, ...overrides }}
      initialQuota={{ live: 3, max: 5 }}
      nowIso={NOW}
    />,
  );
}

function submit(container: HTMLElement) {
  const form = container.querySelector("form");
  if (!form) throw new Error("no form");
  act(() => {
    fireEvent.submit(form);
  });
}

describe("ListingForm (sell)", () => {
  beforeEach(() => {
    sessionStorage.clear();
    Element.prototype.scrollIntoView = vi.fn();
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });
  });

  afterEach(() => {
    cleanup();
    showToast.mockReset();
  });

  it("uses the Figma labels with no required asterisks", () => {
    const { container } = renderCreate();

    for (const label of [
      `รูปภาพ (${LIMITS.imagesPerListing.min}–${LIMITS.imagesPerListing.max} รูป)`,
      "ชื่อสินค้า",
      "ราคา (บาท)",
      "หมวดหมู่",
      "ตึก (ไม่บังคับ)",
      "รายละเอียด",
      `แท็ก (สูงสุด ${LIMITS.tagsPerListing})`,
      "LINE ID",
      "Instagram",
      "Facebook (ลิงก์โปรไฟล์)",
    ]) {
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    }
    expect(container.querySelector(".text-danger")?.textContent ?? "").not.toContain("*");
    expect(screen.getByPlaceholderText("พิมพ์แท็กแล้วกด Enter")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /เพิ่ม$/ })).toBeNull();
  });

  it("shows the quota notice, the expiry note and the acknowledgement copy", () => {
    renderCreate();

    expect(screen.getByTestId("sell-mobile-notice").textContent).toBe(
      `คุณมีประกาศที่แสดงอยู่ 3 จาก 5 รายการ ประกาศใหม่จะแสดง ${LIMITS.listingDays} วัน`,
    );
    expect(screen.getByTestId("sell-header-pill").textContent).toBe(
      "ประกาศที่แสดงอยู่ 3 จาก 5 รายการ",
    );
    expect(
      screen.getByText(
        `หมดอายุใน ${LIMITS.listingDays} วัน ต่ออายุได้ภายใน ${LIMITS.graceHours / 24} วันหลังหมดอายุ`,
      ),
    ).toBeTruthy();
    expect(
      screen.getByText("ฉันรับทราบว่าช่องทางติดต่อนี้จะแสดงต่อผู้ใช้ทุกคนที่เข้าสู่ระบบ"),
    ).toBeTruthy();
    expect(screen.getByText("เลือกไว้จากโปรไฟล์ของคุณ")).toBeTruthy();
  });

  it("toasts how many fields still need attention and asks for a category", () => {
    const { container } = renderCreate();

    submit(container);

    // Photos, title, price, category, contact links and the acknowledgement.
    expect(showToast).toHaveBeenCalledWith("กรอกข้อมูลให้ครบก่อนลงประกาศ (6 ช่อง)", {
      tone: "alert",
    });
    expect(screen.getByText("กรุณาเลือกหมวดหมู่")).toBeTruthy();
  });

  it("updates the live preview card from the form", () => {
    renderCreate();
    const card = screen.getByTestId("listing-preview-card");
    expect(within(card).getByText("ชื่อสินค้า")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("ชื่อสินค้า"), { target: { value: "พัดลมตั้งพื้น" } });
    fireEvent.change(screen.getByLabelText("ราคา (บาท)"), { target: { value: "350" } });

    expect(within(card).getByText("พัดลมตั้งพื้น")).toBeTruthy();
    expect(within(card).getByText("฿350")).toBeTruthy();
    expect(within(card).getByText("ตึกจำปา · เพิ่งลง")).toBeTruthy();
  });

  it("adds tags on Enter and on a comma, normalized and without duplicates", () => {
    renderCreate();
    const input = screen.getByLabelText(`แท็ก (สูงสุด ${LIMITS.tagsPerListing})`);

    fireEvent.change(input, { target: { value: "#พัดลม" } });
    fireEvent.keyDown(input, { key: "Enter" });
    fireEvent.change(input, { target: { value: "Fan,พัดลม," } });

    const chips = screen.getByRole("list", { name: "แท็กที่ใส่แล้ว" });
    expect(within(chips).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "#พัดลม",
      "#fan",
    ]);
    expect((input as HTMLInputElement).value).toBe("");

    fireEvent.click(screen.getByRole("button", { name: "ลบแท็ก fan" }));
    expect(within(chips).getAllByRole("listitem")).toHaveLength(1);
  });

  it("says contacts were filled from the saved ones, with a link to the profile", () => {
    renderCreate({ defaultContactLinks: { line: "nat.champa" } });

    expect(screen.getByText("กรอกจากช่องทางที่บันทึกไว้")).toBeTruthy();
    expect(screen.getByRole("link", { name: "จัดการในโปรไฟล์" }).getAttribute("href")).toBe(
      "/me/profile",
    );
    expect(screen.queryByText("อัปเดตช่องทางที่บันทึกไว้ด้วย")).toBeNull();

    fireEvent.change(screen.getByLabelText("LINE ID"), { target: { value: "other.id" } });
    expect(screen.queryByText("กรอกจากช่องทางที่บันทึกไว้")).toBeNull();
    expect(screen.getByText("อัปเดตช่องทางที่บันทึกไว้ด้วย")).toBeTruthy();
  });
});

describe("ListingForm (edit)", () => {
  beforeEach(() => {
    sessionStorage.clear();
    routerPush.mockReset();
    publishListingMock.mockReset();
    discardUploadMock.mockClear();
    editListingMock.mockReset();
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    cleanup();
    showToast.mockReset();
  });

  function renderEdit() {
    return render(
      <ListingForm
        mode="edit"
        userId="u1"
        meta={meta}
        profile={profile}
        initialQuota={{ live: 3, max: 5 }}
        existingItem={existingItem}
        nowIso={NOW}
      />,
    );
  }

  it("says editing keeps the expiry date and how long is left", () => {
    renderEdit();

    expect(screen.getByTestId("sell-mobile-notice").textContent).toBe(
      "การแก้ไขไม่เปลี่ยนวันหมดอายุ ประกาศนี้หมดอายุใน 13 วัน",
    );
    expect(screen.getByTestId("sell-header-pill").textContent).toBe("หมดอายุใน 13 วัน");
    expect(screen.getByText("บันทึกแล้ว ประกาศจะอัปเดตทันที")).toBeTruthy();
    expect(screen.getByText("รูปที่ถูกแทนที่หรือลบออกจะถูกลบถาวรเมื่อกดบันทึก")).toBeTruthy();
    // Tags stay editable, and there is no acknowledgement box on edit.
    expect(screen.getByText("#พัดลม")).toBeTruthy();
    expect(screen.queryByText(/ฉันรับทราบ/)).toBeNull();
  });

  it("toasts with the save wording when a field is wrong", () => {
    const { container } = renderEdit();
    fireEvent.change(screen.getByLabelText("ชื่อสินค้า"), { target: { value: "" } });

    submit(container);

    expect(showToast).toHaveBeenCalledWith("กรอกข้อมูลให้ครบก่อนบันทึก (1 ช่อง)", {
      tone: "alert",
    });
  });

  it("discards uploaded tiles and clears draft on cancelEditing, and redirects on POLICY_ACK_REQUIRED", async () => {
    const uploadUuid = "22222222-2222-4222-8222-222222222222";
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:edit-preview");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    prepareImageMock.mockResolvedValueOnce({
      blob: new Blob(["img"], { type: "image/webp" }),
      contentType: "image/webp",
    });
    requestUploadSlotsMock.mockResolvedValueOnce({
      ok: true,
      slots: [
        {
          uploadId: uploadUuid,
          url: "https://s3.test/upload",
          fields: {},
          expiresAt: "2026-12-22T00:00:00Z",
        },
      ],
    });
    uploadBlobMock.mockResolvedValueOnce(undefined);

    const { container, unmount } = renderEdit();
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    await act(async () => {
      fireEvent.change(input, {
        target: { files: [new File(["img"], "photo.jpg", { type: "image/jpeg" })] },
      });
    });

    expect(screen.getByText("รูปใหม่")).toBeTruthy();
    expect(sessionStorage.getItem(`draft:edit:${existingItem.id}`)).toContain(uploadUuid);

    fireEvent.click(screen.getAllByRole("button", { name: "ยกเลิก" })[0]!);

    expect(discardUploadMock).toHaveBeenCalledWith(uploadUuid);
    expect(sessionStorage.getItem(`draft:edit:${existingItem.id}`)).toBeNull();
    expect(routerPush).toHaveBeenCalledWith("/me/listings");
    unmount();

    routerPush.mockReset();
    editListingMock.mockResolvedValueOnce({ ok: false, code: "POLICY_ACK_REQUIRED" });
    const second = renderEdit();
    await act(async () => {
      submit(second.container);
    });
    expect(routerPush).toHaveBeenCalledWith(
      `/welcome?next=${encodeURIComponent(`/items/${existingItem.id}/edit`)}`,
    );
  });

  it("removes draft from sessionStorage when user clears all entered fields and tags", () => {
    render(
      <ListingForm
        mode="create"
        userId="u1"
        meta={meta}
        profile={profile}
        initialQuota={{ live: 3, max: 5 }}
        nowIso={NOW}
      />,
    );

    const titleInput = screen.getByLabelText("ชื่อสินค้า");
    fireEvent.change(titleInput, { target: { value: "โต๊ะ" } });
    expect(sessionStorage.getItem("draft:sell")).not.toBeNull();

    fireEvent.change(titleInput, { target: { value: "" } });
    expect(sessionStorage.getItem("draft:sell")).toBeNull();
  });

  it("restores cleared fields, deleted existing images, and reordered uploaded images in edit mode", async () => {
    const multiImageItem: SellerItem = {
      ...existingItem,
      description: "รายละเอียดเดิม",
      tags: ["พัดลม", "ของหอ"],
      contactLinks: { line: "nat.champa", instagram: "nat.ig" },
      images: [
        { id: "img-1", baseUrl: "http://img.localhost/items/x/img-1", width: 800, height: 800 },
        { id: "img-2", baseUrl: "http://img.localhost/items/x/img-2", width: 800, height: 800 },
      ],
    };
    const newUploadId = "33333333-3333-4333-8333-333333333333";

    sessionStorage.setItem(
      `draft:edit:${multiImageItem.id}`,
      JSON.stringify({
        userId: "u1",
        title: multiImageItem.title,
        description: "",
        priceText: String(multiImageItem.priceThb),
        categoryId: String(multiImageItem.categoryId),
        dormBuildingId: "",
        tags: [],
        contactLinks: { line: "", instagram: "nat.ig", facebook: "" },
        uploadIds: [newUploadId],
        editImages: [
          { kind: "upload", id: newUploadId },
          { kind: "existing", id: "img-2" },
        ],
        updatedAt: Date.now(),
      }),
    );

    editListingMock.mockResolvedValueOnce({
      ok: true,
      item: { ...multiImageItem, description: "", dormBuildingId: null, tags: [] },
    });

    const { container } = render(
      <ListingForm
        mode="edit"
        userId="u1"
        meta={meta}
        profile={profile}
        initialQuota={{ live: 3, max: 5 }}
        existingItem={multiImageItem}
        nowIso={NOW}
      />,
    );

    expect((screen.getByLabelText("รายละเอียด") as HTMLTextAreaElement).value).toBe("");
    expect((screen.getByLabelText("LINE ID") as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText("Instagram") as HTMLInputElement).value).toBe("nat.ig");
    expect(screen.queryByText("#พัดลม")).toBeNull();
    expect(screen.getAllByTestId("photo-tile")).toHaveLength(2);

    await act(async () => {
      submit(container);
    });

    expect(editListingMock).toHaveBeenCalledWith(
      multiImageItem.id,
      expect.objectContaining({
        description: "",
        dormBuildingId: null,
        tags: [],
        contactLinks: { instagram: "nat.ig" },
        images: [{ uploadId: newUploadId }, { imageId: "img-2" }],
      }),
    );
  });

  it("clears edit draft when reverted to match existingItem and preserves draft when all text cleared", () => {
    const { unmount } = renderEdit();
    const titleInput = screen.getByLabelText("ชื่อสินค้า");

    fireEvent.change(titleInput, { target: { value: "ชื่อใหม่" } });
    expect(sessionStorage.getItem(`draft:edit:${existingItem.id}`)).not.toBeNull();

    // Clearing title in edit mode must keep the draft because it differs from existingItem.
    fireEvent.change(titleInput, { target: { value: "" } });
    expect(sessionStorage.getItem(`draft:edit:${existingItem.id}`)).not.toBeNull();

    // Reverting title back to existingItem clears the edit draft.
    fireEvent.change(titleInput, { target: { value: existingItem.title } });
    expect(sessionStorage.getItem(`draft:edit:${existingItem.id}`)).toBeNull();
    unmount();
  });

  it("maps nested validation field paths, unmapped server validation banner, and edit IMAGE_INVALID fallback", async () => {
    editListingMock.mockResolvedValueOnce({
      ok: false,
      code: "VALIDATION_FAILED",
      fields: {
        "tags.0": "INVALID_TAG",
        "images.0.uploadId": "BAD_UPLOAD",
        dormBuildingId: "UNKNOWN_DORM_BUILDING",
      },
    });
    const first = renderEdit();
    await act(async () => {
      submit(first.container);
    });
    expect(screen.getByText(/แท็กยาวได้ไม่เกิน/)).toBeTruthy();
    expect(screen.getByText(/ใส่รูปอย่างน้อย/)).toBeTruthy();
    expect(screen.getByText("ตึกที่เลือกไม่ถูกต้องหรือไม่มีในระบบ")).toBeTruthy();
    first.unmount();

    editListingMock.mockResolvedValueOnce({
      ok: false,
      code: "VALIDATION_FAILED",
      fields: { _root: "At least one field must be provided" },
    });
    const second = renderEdit();
    await act(async () => {
      submit(second.container);
    });
    expect(screen.getByText("ข้อมูลบางช่องไม่ถูกต้อง กรุณาตรวจสอบก่อนบันทึก")).toBeTruthy();
    second.unmount();

    editListingMock.mockResolvedValueOnce({
      ok: false,
      code: "IMAGE_INVALID",
    });
    const third = renderEdit();
    await act(async () => {
      submit(third.container);
    });
    expect(screen.getByText("รูปนี้ใช้ไม่ได้ เลือกไฟล์ JPEG หรือ PNG")).toBeTruthy();
  });

  it("resets submitting state and renders offline banner if editListingAction rejects", async () => {
    editListingMock.mockRejectedValueOnce(new Error("RPC failure"));
    const { container } = renderEdit();

    await act(async () => {
      submit(container);
    });

    expect(screen.getByRole("alert").textContent).toContain("ระบบปิดปรับปรุงชั่วคราว");
    const submitBtn = screen.getByRole("button", { name: "บันทึกการแก้ไข" }) as HTMLButtonElement;
    expect(submitBtn.disabled).toBe(false);
  });
});
