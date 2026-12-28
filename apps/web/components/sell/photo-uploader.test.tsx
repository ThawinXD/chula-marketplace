import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetHeaderProfileTestState } from "@/lib/header-profile";
import { PhotoUploader, type PhotoTile } from "./photo-uploader";

const { requestUploadSlotsMock, discardUploadMock, prepareImageMock, uploadBlobMock } = vi.hoisted(() => ({
  requestUploadSlotsMock: vi.fn(),
  discardUploadMock: vi.fn(async () => {}),
  prepareImageMock: vi.fn(),
  uploadBlobMock: vi.fn(),
}));

vi.mock("@/app/sell/actions", () => ({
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
vi.mock("@/components/ui/listing-image", () => ({
  ListingImage: ({ alt }: { alt: string }) => <span role="img" aria-label={alt} />,
}));

const existing = (id: string): PhotoTile => ({
  kind: "existing",
  localId: id,
  imageId: id,
  baseUrl: `http://img.localhost/items/x/${id}`,
});
const uploaded = (id: string): PhotoTile => ({
  kind: "upload",
  localId: id,
  previewUrl: null,
  status: "done",
  progress: 100,
  uploadId: id,
});

function Harness({
  initial,
  mode,
  onSessionExpired,
  onPolicyAckRequired,
}: {
  initial: PhotoTile[];
  mode?: "create" | "edit";
  onSessionExpired?: () => void;
  onPolicyAckRequired?: () => void;
}) {
  const [tiles, setTiles] = useState(initial);
  return (
    <>
      <PhotoUploader
        tiles={tiles}
        minPhotos={1}
        maxPhotos={3}
        maxUnpublishedUploads={6}
        onChange={setTiles}
        mode={mode}
        onSessionExpired={onSessionExpired}
        onPolicyAckRequired={onPolicyAckRequired}
      />
      <output data-testid="order">{tiles.map((t) => `${t.localId}:${t.kind === "upload" ? t.status : "existing"}`).join(",")}</output>
    </>
  );
}

function dataTransfer() {
  const data: Record<string, string> = {};
  return {
    types: [] as string[],
    files: [] as File[],
    effectAllowed: "",
    dropEffect: "",
    setData: (k: string, v: string) => {
      data[k] = v;
    },
    getData: (k: string) => data[k] ?? "",
  };
}

describe("PhotoUploader", () => {
  beforeEach(() => {
    resetHeaderProfileTestState();
    requestUploadSlotsMock.mockReset();
    discardUploadMock.mockClear();
    prepareImageMock.mockReset();
    uploadBlobMock.mockReset();
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:preview-1");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    resetHeaderProfileTestState();
    vi.restoreAllMocks();
  });

  it("marks the cover รูปหลัก and, when editing, new photos รูปใหม่", () => {
    render(<Harness initial={[existing("a"), uploaded("b")]} mode="edit" />);
    const [cover, added] = screen.getAllByTestId("photo-tile");

    expect(within(cover!).getByText("รูปหลัก")).toBeTruthy();
    expect(within(added!).getByText("รูปใหม่")).toBeTruthy();
  });

  it("does not mark new photos when creating a listing", () => {
    render(<Harness initial={[uploaded("a"), uploaded("b")]} />);

    expect(screen.queryByText("รูปใหม่")).toBeNull();
    expect(screen.getByText("รูปแรกคือรูปหลัก ลากเพื่อเรียงลำดับ")).toBeTruthy();
  });

  it("reorders photos by dragging one onto another", () => {
    render(<Harness initial={[existing("a"), existing("b"), existing("c")]} />);
    const tiles = screen.getAllByTestId("photo-tile");
    const dt = dataTransfer();

    fireEvent.dragStart(tiles[2]!, { dataTransfer: dt });
    fireEvent.dragOver(tiles[0]!, { dataTransfer: dt });
    fireEvent.drop(tiles[0]!, { dataTransfer: dt });

    expect(screen.getByTestId("order").textContent).toBe("c:existing,a:existing,b:existing");
  });

  it("makes a photo the cover with its star button", () => {
    render(<Harness initial={[existing("a"), existing("b")]} />);

    fireEvent.click(screen.getByRole("button", { name: "ตั้งรูปที่ 2 เป็นรูปหลัก" }));

    expect(screen.getByTestId("order").textContent).toBe("b:existing,a:existing");
  });

  it("batches multi-file slot requests into one call and discards slot if presigned upload fails", async () => {
    prepareImageMock.mockResolvedValue({
      blob: new Blob(["img"], { type: "image/webp" }),
      contentType: "image/webp",
    });
    requestUploadSlotsMock.mockResolvedValueOnce({
      ok: true,
      slots: [
        { uploadId: "u-1", url: "https://s3.test/1", fields: {}, expiresAt: "2026-12-22T00:00:00Z" },
        { uploadId: "u-2", url: "https://s3.test/2", fields: {}, expiresAt: "2026-12-22T00:00:00Z" },
      ],
    });
    uploadBlobMock.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("S3 500"));

    const { container } = render(<Harness initial={[]} />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const files = [
      new File(["a"], "a.jpg", { type: "image/jpeg" }),
      new File(["b"], "b.jpg", { type: "image/jpeg" }),
    ];
    fireEvent.change(input, { target: { files } });

    await waitFor(() => {
      expect(requestUploadSlotsMock).toHaveBeenCalledTimes(1);
      expect(requestUploadSlotsMock).toHaveBeenCalledWith({
        files: [
          { contentType: "image/webp", size: 3 },
          { contentType: "image/webp", size: 3 },
        ],
      });
      expect(discardUploadMock).toHaveBeenCalledWith("u-2");
    });

    expect(screen.getAllByTestId("photo-tile")).toHaveLength(2);
    expect(screen.getByTestId("order").textContent).toContain(":done");
    expect(screen.getByTestId("order").textContent).toContain(":failed");
  });

  it("triggers onPolicyAckRequired and clears restored failed tile on retry", async () => {
    const onPolicyAckRequired = vi.fn();
    prepareImageMock.mockResolvedValue({
      blob: new Blob(["img"], { type: "image/webp" }),
      contentType: "image/webp",
    });
    requestUploadSlotsMock.mockResolvedValueOnce({ ok: false, code: "POLICY_ACK_REQUIRED" });

    const { container } = render(
      <Harness
        initial={[
          {
            kind: "upload",
            localId: "restored-failed",
            previewUrl: null,
            status: "failed",
            progress: 0,
            errorMessage: "อัปโหลดไม่สำเร็จ",
          },
        ]}
        onPolicyAckRequired={onPolicyAckRequired}
      />,
    );

    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const clickSpy = vi.spyOn(input, "click").mockImplementation(() => {});
    fireEvent.click(screen.getByRole("button", { name: "ลองใหม่" }));
    expect(clickSpy).toHaveBeenCalled();
    expect(screen.queryByTestId("photo-tile")).toBeNull();

    fireEvent.change(input, {
      target: { files: [new File(["c"], "c.jpg", { type: "image/jpeg" })] },
    });
    await waitFor(() => {
      expect(onPolicyAckRequired).toHaveBeenCalledTimes(1);
    });
  });

  it("marks tile failed when requestUploadSlotsAction rejects instead of leaving it stuck uploading", async () => {
    prepareImageMock.mockResolvedValue({
      blob: new Blob(["img"], { type: "image/webp" }),
      contentType: "image/webp",
    });
    requestUploadSlotsMock.mockRejectedValueOnce(new Error("RPC failed"));

    const { container } = render(<Harness initial={[]} />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;

    fireEvent.change(input, {
      target: { files: [new File(["c"], "c.jpg", { type: "image/jpeg" })] },
    });

    await waitFor(() => {
      expect(screen.getByTestId("order").textContent).toContain(":failed");
    });
  });
});
