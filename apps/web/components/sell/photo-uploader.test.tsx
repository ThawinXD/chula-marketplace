import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PhotoUploader, type PhotoTile } from "./photo-uploader";

vi.mock("@/app/sell/actions", () => ({
  requestUploadSlotsAction: vi.fn(),
  discardUploadAction: vi.fn(),
}));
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

function Harness({ initial, mode }: { initial: PhotoTile[]; mode?: "create" | "edit" }) {
  const [tiles, setTiles] = useState(initial);
  return (
    <>
      <PhotoUploader tiles={tiles} onChange={setTiles} mode={mode} />
      <output data-testid="order">{tiles.map((t) => t.localId).join(",")}</output>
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
  afterEach(cleanup);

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

    expect(screen.getByTestId("order").textContent).toBe("c,a,b");
  });

  it("makes a photo the cover with its star button", () => {
    render(<Harness initial={[existing("a"), existing("b")]} />);

    fireEvent.click(screen.getByRole("button", { name: "ตั้งรูปที่ 2 เป็นรูปหลัก" }));

    expect(screen.getByTestId("order").textContent).toBe("b,a");
  });
});
