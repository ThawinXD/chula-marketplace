import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setViewport } from "./account-test-fixtures";
import { AvatarCropper } from "./avatar-cropper";

const file = new File([new Uint8Array([1, 2, 3])], "me.jpg", { type: "image/jpeg" });

describe("AvatarCropper", () => {
  beforeEach(() => {
    // jsdom can't decode images; the cropper shows its error and keeps its controls.
    vi.stubGlobal("createImageBitmap", () => Promise.reject(new Error("no decoder")));
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("is a light modal on desktop with a close button and cancel beside use-this-photo", () => {
    setViewport(true);
    const onCancel = vi.fn();
    render(
      <AvatarCropper file={file} onCancel={onCancel} onPickAnother={vi.fn()} onConfirm={vi.fn()} />,
    );
    const dialog = screen.getByRole("dialog", { name: "ปรับรูปโปรไฟล์" });
    expect(dialog.querySelector(".bg-surface")).not.toBeNull();
    expect(screen.getByRole("button", { name: "ใช้รูปนี้" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "เลือกรูปอื่น" }).className).toContain(
      "text-primary",
    );

    fireEvent.click(screen.getByRole("button", { name: "ยกเลิก" }));
    fireEvent.click(screen.getByRole("button", { name: "ปิด" }));
    expect(onCancel).toHaveBeenCalledTimes(2);
  });

  it("is a dark full screen on mobile with a full-width crop stage and a white pick-another button", () => {
    setViewport(false);
    render(
      <AvatarCropper file={file} onCancel={vi.fn()} onPickAnother={vi.fn()} onConfirm={vi.fn()} />,
    );
    const dialog = screen.getByRole("dialog", { name: "ปรับรูปโปรไฟล์" });
    expect(dialog.className).toContain("bg-text");
    expect(screen.queryByRole("button", { name: "ปิด" })).toBeNull();
    expect(screen.getByTestId("crop-stage").className).toContain("w-full");
    const pick = screen.getByRole("button", { name: "เลือกรูปอื่น" });
    expect(pick.className).toContain("bg-surface");
    expect(pick.className).toContain("text-text");
  });

  it("closes on Escape", () => {
    setViewport(true);
    const onCancel = vi.fn();
    render(
      <AvatarCropper file={file} onCancel={onCancel} onPickAnother={vi.fn()} onConfirm={vi.fn()} />,
    );
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledOnce();
  });
});
