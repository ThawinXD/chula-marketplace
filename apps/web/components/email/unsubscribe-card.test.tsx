import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OFFLINE_BANNER_COPY } from "@/lib/copy/errors";
import { parseUnsubscribeParams } from "@/lib/email-unsubscribe";
import { UnsubscribeCard } from "./unsubscribe-card";

const { unsubscribeActionMock } = vi.hoisted(() => ({ unsubscribeActionMock: vi.fn() }));
vi.mock("@/app/email/unsubscribe/actions", () => ({ unsubscribeAction: unsubscribeActionMock }));
vi.mock("@/components/layout/status-provider", () => ({
  useSiteStatus: () => ({ mode: "normal", isOffline: false, announcement: null }),
}));

const USER_ID = "11111111-1111-4111-8111-111111111111";
const TOKEN = "abcdefghijklmnopqrstuvwxyz012345";

describe("parseUnsubscribeParams", () => {
  it("accepts a well-formed link and rejects missing or bad parameters", () => {
    expect(parseUnsubscribeParams({ u: USER_ID, c: "moderation", t: TOKEN })).toEqual({
      userId: USER_ID,
      category: "moderation",
      token: TOKEN,
    });
    expect(parseUnsubscribeParams(new URLSearchParams(`u=${USER_ID}&c=expiry&t=${TOKEN}`))).not.toBeNull();
    expect(parseUnsubscribeParams({ u: USER_ID, c: "expiry" })).toBeNull();
    expect(parseUnsubscribeParams({ u: USER_ID, c: "promo", t: TOKEN })).toBeNull();
    expect(parseUnsubscribeParams({ u: "x", c: "expiry", t: TOKEN })).toBeNull();
  });
});

describe("UnsubscribeCard", () => {
  beforeEach(() => unsubscribeActionMock.mockReset());
  afterEach(cleanup);

  async function submit() {
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "หยุดรับอีเมล" }));
    });
  }

  it("asks before unsubscribing, naming the category, and does not call the action on render", () => {
    render(<UnsubscribeCard request={{ userId: USER_ID, category: "expiry", token: TOKEN }} />);
    expect(screen.getByRole("heading", { name: "หยุดรับอีเมลเตือนประกาศหมดอายุ?" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "หยุดรับอีเมล" })).toBeTruthy();
    expect(unsubscribeActionMock).not.toHaveBeenCalled();
  });

  it("names the moderation category", () => {
    render(<UnsubscribeCard request={{ userId: USER_ID, category: "moderation", token: TOKEN }} />);
    expect(screen.getByRole("heading", { name: "หยุดรับอีเมลแจ้งผลการตรวจสอบประกาศ?" })).toBeTruthy();
  });

  it("shows the invalid-link state with a settings link when the parameters are bad", () => {
    render(<UnsubscribeCard request={null} />);
    expect(screen.getByRole("heading", { name: "ลิงก์ไม่ถูกต้อง" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "ไปที่การตั้งค่า" }).getAttribute("href")).toBe(
      "/me/notifications?tab=email",
    );
    expect(screen.queryByRole("button", { name: "หยุดรับอีเมล" })).toBeNull();
  });

  it("submits the link's parameters and shows the done state", async () => {
    unsubscribeActionMock.mockResolvedValue({ status: "done" });
    render(<UnsubscribeCard request={{ userId: USER_ID, category: "expiry", token: TOKEN }} />);
    await submit();

    const formData = unsubscribeActionMock.mock.calls[0]?.[1] as FormData;
    expect(formData.get("u")).toBe(USER_ID);
    expect(formData.get("c")).toBe("expiry");
    expect(formData.get("t")).toBe(TOKEN);
    expect(screen.getByRole("heading", { name: "หยุดส่งแล้ว" })).toBeTruthy();
    expect(
      screen.getByRole("link", { name: "บัญชี › การแจ้งเตือน" }).getAttribute("href"),
    ).toBe("/me/notifications?tab=email");
  });

  it("shows the unusable-link state on 403", async () => {
    unsubscribeActionMock.mockResolvedValue({ status: "forbidden" });
    render(<UnsubscribeCard request={{ userId: USER_ID, category: "moderation", token: TOKEN }} />);
    await submit();
    expect(screen.getByRole("heading", { name: "ลิงก์นี้ใช้ไม่ได้" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "ไปที่การตั้งค่า" })).toBeTruthy();
  });

  it("keeps the prompt and shows the offline message when the API is down", async () => {
    unsubscribeActionMock.mockResolvedValue({
      status: "error",
      message: "ระบบปิดปรับปรุงชั่วคราว ทำรายการไม่ได้ในขณะนี้",
    });
    render(<UnsubscribeCard request={{ userId: USER_ID, category: "expiry", token: TOKEN }} />);
    await submit();
    expect(screen.getByRole("alert").textContent).toContain("ระบบปิดปรับปรุงชั่วคราว");
    expect(screen.getByRole("button", { name: "หยุดรับอีเมล" })).toBeTruthy();
  });

  it("catches rejected Server Action calls without crashing to an error boundary", async () => {
    unsubscribeActionMock.mockRejectedValueOnce(new Error("Server action skew"));
    render(<UnsubscribeCard request={{ userId: USER_ID, category: "expiry", token: TOKEN }} />);
    await submit();
    expect(screen.getByRole("alert").textContent).toContain(OFFLINE_BANNER_COPY);
    expect(screen.getByRole("button", { name: "หยุดรับอีเมล" })).toBeTruthy();
  });
});
