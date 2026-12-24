import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NotificationEmailCard, normalizeCodeInput } from "./notification-email-card";

const {
  pushMock,
  refreshMock,
  showToastMock,
  clearHeaderProfileMock,
  requestMock,
  verifyMock,
  removeMock,
} = vi.hoisted(() => ({
  pushMock: vi.fn(),
  refreshMock: vi.fn(),
  showToastMock: vi.fn(),
  clearHeaderProfileMock: vi.fn(),
  requestMock: vi.fn(),
  verifyMock: vi.fn(),
  removeMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, refresh: refreshMock, replace: vi.fn() }),
}));
vi.mock("@/components/ui/toast", () => ({
  useToast: () => ({ showToast: showToastMock }),
}));
vi.mock("@/lib/header-profile", () => ({
  clearHeaderProfile: clearHeaderProfileMock,
}));
vi.mock("@/app/me/notifications/actions", () => ({
  requestNotificationEmailAction: requestMock,
  verifyNotificationEmailAction: verifyMock,
  removeNotificationEmailAction: removeMock,
}));

const GOOGLE_EMAIL = "nat@student.chula.ac.th";
const NEW_EMAIL = "nat.s@gmail.com";

function pendingState(overrides?: Partial<{ email: string; resendAvailableAt: string; sendFailed: boolean }>) {
  return {
    address: null,
    pending: {
      email: overrides?.email ?? NEW_EMAIL,
      expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
      resendAvailableAt: overrides?.resendAvailableAt ?? new Date(Date.now() + 42_000).toISOString(),
      sendFailed: overrides?.sendFailed ?? false,
    },
  };
}

describe("normalizeCodeInput", () => {
  it("normalizes spaces, Thai digits, prefixes, preserves leading zeros, and slices to 6 digits", () => {
    expect(normalizeCodeInput("123 456")).toBe("123456");
    expect(normalizeCodeInput("๑๒๓๔๕๖")).toBe("123456");
    expect(normalizeCodeInput("รหัส 123456")).toBe("123456");
    expect(normalizeCodeInput("001234")).toBe("001234");
    expect(normalizeCodeInput("0123456789")).toBe("012345");
  });
});

describe("NotificationEmailCard", () => {
  let visibility: DocumentVisibilityState = "visible";

  function setVisibility(state: DocumentVisibilityState) {
    visibility = state;
    document.dispatchEvent(new Event("visibilitychange"));
  }

  beforeEach(() => {
    visibility = "visible";
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => visibility,
    });
    pushMock.mockReset();
    refreshMock.mockReset();
    showToastMock.mockReset();
    clearHeaderProfileMock.mockReset();
    requestMock.mockReset();
    verifyMock.mockReset();
    removeMock.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("starts in the code view when initial.pending is set and not failed", () => {
    render(
      <NotificationEmailCard
        googleEmail={GOOGLE_EMAIL}
        initial={pendingState()}
        isOffline={false}
      />,
    );

    expect(
      screen.getByText(`กำลังส่งรหัสไปที่ ${NEW_EMAIL} ระหว่างนี้ยังส่งการแจ้งเตือนไปที่อีเมลเดิม`),
    ).toBeTruthy();
    const input = screen.getByLabelText("รหัสยืนยัน") as HTMLInputElement;
    expect(input.type).not.toBe("number");
    expect(input.inputMode).toBe("numeric");
    expect(input.autocomplete).toBe("one-time-code");
  });

  it("starts in the address view with the refused email and error when initial.pending.sendFailed is true", () => {
    render(
      <NotificationEmailCard
        googleEmail={GOOGLE_EMAIL}
        initial={pendingState({ sendFailed: true })}
        isOffline={false}
      />,
    );

    const input = screen.getByLabelText("อีเมลที่ต้องการรับการแจ้งเตือน") as HTMLInputElement;
    expect(input.value).toBe(NEW_EMAIL);
    expect(screen.getByRole("alert").textContent).toBe(
      "ส่งไปที่อีเมลนี้ไม่ได้ ตรวจสอบอีเมลหรือใช้อีเมลอื่น",
    );
  });

  it("moves through all three views on success and reverts to Google email", async () => {
    const requested = pendingState();
    requestMock.mockResolvedValueOnce({ ok: true, state: requested });
    verifyMock.mockResolvedValueOnce({ ok: true, state: { address: NEW_EMAIL, pending: null } });
    removeMock.mockResolvedValueOnce({ ok: true, state: { address: null, pending: null } });

    render(
      <NotificationEmailCard
        googleEmail={GOOGLE_EMAIL}
        initial={{ address: null, pending: null }}
        isOffline={false}
      />,
    );

    // Current view with Google address
    expect(screen.getByText("ส่งไปที่")).toBeTruthy();
    expect(screen.getByText(GOOGLE_EMAIL)).toBeTruthy();
    expect(screen.getByText("(อีเมลบัญชี Google)")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "กลับไปใช้อีเมล Google" })).toBeNull();

    // Enter address view
    fireEvent.click(screen.getByRole("button", { name: "เปลี่ยนอีเมล" }));
    const emailInput = screen.getByLabelText("อีเมลที่ต้องการรับการแจ้งเตือน") as HTMLInputElement;
    expect(emailInput.type).toBe("email");
    expect(emailInput.autocomplete).toBe("email");
    expect(document.activeElement).toBe(emailInput);

    // Submit valid email
    fireEvent.change(emailInput, { target: { value: NEW_EMAIL } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "ส่งรหัสยืนยัน" }));
    });
    expect(requestMock).toHaveBeenCalledWith(NEW_EMAIL);

    // Enter code view
    const codeInput = screen.getByLabelText("รหัสยืนยัน") as HTMLInputElement;
    expect(document.activeElement).toBe(codeInput);
    const verifyButton = screen.getByRole("button", { name: "ยืนยัน" }) as HTMLButtonElement;
    expect(verifyButton.disabled).toBe(true);

    // Partial code keeps button disabled
    fireEvent.change(codeInput, { target: { value: "1234" } });
    expect(verifyButton.disabled).toBe(true);

    // Thai digits + spaces normalize to 6 digits and enable submit
    fireEvent.change(codeInput, { target: { value: "๑๒๓ ๔๕๖" } });
    expect(codeInput.value).toBe("123456");
    expect(verifyButton.disabled).toBe(false);

    await act(async () => {
      fireEvent.click(verifyButton);
    });
    expect(verifyMock).toHaveBeenCalledWith("123456");
    expect(showToastMock).toHaveBeenCalledWith("เปลี่ยนอีเมลรับการแจ้งเตือนแล้ว");

    // Current view with new address
    expect(screen.getByText(NEW_EMAIL)).toBeTruthy();
    expect(screen.queryByText("(อีเมลบัญชี Google)")).toBeNull();

    // Revert to Google address
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "กลับไปใช้อีเมล Google" }));
    });
    expect(removeMock).toHaveBeenCalledTimes(1);
    expect(showToastMock).toHaveBeenCalledWith("กลับไปใช้อีเมล Google แล้ว");
    expect(screen.getByText(GOOGLE_EMAIL)).toBeTruthy();
    expect(screen.getByText("(อีเมลบัญชี Google)")).toBeTruthy();
  });

  it("keeps the code view and shows tries left on EMAIL_CODE_INVALID", async () => {
    verifyMock.mockResolvedValueOnce({
      ok: false,
      code: "EMAIL_CODE_INVALID",
      attemptsLeft: 4,
    });

    render(
      <NotificationEmailCard
        googleEmail={GOOGLE_EMAIL}
        initial={pendingState()}
        isOffline={false}
      />,
    );

    const codeInput = screen.getByLabelText("รหัสยืนยัน");
    fireEvent.change(codeInput, { target: { value: "123465" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "ยืนยัน" }));
    });

    expect(screen.getByLabelText("รหัสยืนยัน")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toBe(
      "รหัสไม่ถูกต้อง ใช้รหัสจากอีเมลล่าสุด เหลืออีก 4 ครั้ง",
    );
  });

  it("returns to the address view with the address filled in on EMAIL_CODE_EXPIRED", async () => {
    verifyMock.mockResolvedValueOnce({
      ok: false,
      code: "EMAIL_CODE_EXPIRED",
    });

    render(
      <NotificationEmailCard
        googleEmail={GOOGLE_EMAIL}
        initial={pendingState()}
        isOffline={false}
      />,
    );

    fireEvent.change(screen.getByLabelText("รหัสยืนยัน"), { target: { value: "123456" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "ยืนยัน" }));
    });

    const emailInput = screen.getByLabelText("อีเมลที่ต้องการรับการแจ้งเตือน") as HTMLInputElement;
    expect(emailInput.value).toBe(NEW_EMAIL);
    expect(document.activeElement).toBe(emailInput);
    expect(screen.getByRole("alert").textContent).toBe(
      "รหัสหมดอายุหรือลองผิดเกินกำหนด ขอรหัสใหม่อีกครั้ง",
    );
  });

  it("refreshes once on tab return in the code view, keeps typed digits if not failed, and switches to address view on sendFailed", () => {
    const initial = pendingState();
    const { rerender } = render(
      <NotificationEmailCard googleEmail={GOOGLE_EMAIL} initial={initial} isOffline={false} />,
    );

    const codeInput = screen.getByLabelText("รหัสยืนยัน") as HTMLInputElement;
    fireEvent.change(codeInput, { target: { value: "1234" } });

    act(() => setVisibility("hidden"));
    act(() => setVisibility("visible"));
    expect(refreshMock).toHaveBeenCalledTimes(1);

    // Second visibility change for the same pending verification does not refresh again
    act(() => setVisibility("hidden"));
    act(() => setVisibility("visible"));
    expect(refreshMock).toHaveBeenCalledTimes(1);

    // New initial without sendFailed preserves typed digits
    rerender(
      <NotificationEmailCard
        googleEmail={GOOGLE_EMAIL}
        initial={{ ...initial, pending: { ...initial.pending, sendFailed: false } }}
        isOffline={false}
      />,
    );
    expect((screen.getByLabelText("รหัสยืนยัน") as HTMLInputElement).value).toBe("1234");

    // New initial with sendFailed moves to address view with error
    rerender(
      <NotificationEmailCard
        googleEmail={GOOGLE_EMAIL}
        initial={{ ...initial, pending: { ...initial.pending, sendFailed: true } }}
        isOffline={false}
      />,
    );
    const emailInput = screen.getByLabelText("อีเมลที่ต้องการรับการแจ้งเตือน") as HTMLInputElement;
    expect(emailInput.value).toBe(NEW_EMAIL);
    expect(screen.getByRole("alert").textContent).toBe(
      "ส่งไปที่อีเมลนี้ไม่ได้ ตรวจสอบอีเมลหรือใช้อีเมลอื่น",
    );
  });

  it("keeps resend disabled until resendAvailableAt and enables it once the countdown ends", async () => {
    vi.useFakeTimers();
    const now = new Date("2026-12-24T12:00:00.000Z");
    vi.setSystemTime(now);

    const initial = pendingState({
      resendAvailableAt: new Date(now.getTime() + 5_000).toISOString(),
    });
    requestMock.mockResolvedValueOnce({
      ok: true,
      state: pendingState({ resendAvailableAt: new Date(now.getTime() + 65_000).toISOString() }),
    });

    render(<NotificationEmailCard googleEmail={GOOGLE_EMAIL} initial={initial} isOffline={false} />);

    const waiting = screen.getByRole("button", { name: "ส่งอีกครั้งได้ใน 5 วินาที" }) as HTMLButtonElement;
    expect(waiting.disabled).toBe(true);

    act(() => vi.advanceTimersByTime(5_000));

    const resend = screen.getByRole("button", { name: "ส่งรหัสอีกครั้ง" }) as HTMLButtonElement;
    expect(resend.disabled).toBe(false);

    await act(async () => {
      fireEvent.click(resend);
    });
    expect(requestMock).toHaveBeenCalledWith(NEW_EMAIL);
  });

  it.each([
    ["10 minutes slow", -10 * 60_000],
    ["10 minutes fast", 10 * 60_000],
  ])("counts down by the server's clock when the device clock is %s", async (_label, skewMs) => {
    vi.useFakeTimers();
    const serverNow = Date.parse("2026-12-24T12:00:00.000Z");
    vi.setSystemTime(serverNow + skewMs);

    render(
      <NotificationEmailCard
        googleEmail={GOOGLE_EMAIL}
        initial={pendingState({ resendAvailableAt: new Date(serverNow + 5_000).toISOString() })}
        isOffline={false}
        initialNowMs={serverNow}
      />,
    );
    expect(screen.getByRole("button", { name: "ส่งอีกครั้งได้ใน 5 วินาที" })).toBeTruthy();
    act(() => vi.advanceTimersByTime(1_000));
    expect(screen.getByRole("button", { name: "ส่งอีกครั้งได้ใน 4 วินาที" })).toBeTruthy();
    act(() => vi.advanceTimersByTime(4_000));
    const resend = screen.getByRole("button", { name: "ส่งรหัสอีกครั้ง" });

    // The answer to a resend starts a new 60-second wait on the server's clock.
    requestMock.mockResolvedValueOnce({
      ok: true,
      state: pendingState({ resendAvailableAt: new Date(serverNow + 65_000).toISOString() }),
    });
    await act(async () => {
      fireEvent.click(resend);
    });
    expect(screen.getByRole("button", { name: "ส่งอีกครั้งได้ใน 60 วินาที" })).toBeTruthy();
    act(() => vi.advanceTimersByTime(1_000));
    expect(screen.getByRole("button", { name: "ส่งอีกครั้งได้ใน 59 วินาที" })).toBeTruthy();
  });

  it("says the wrong codes ran out, not the code requests, when verifying is rate limited", async () => {
    verifyMock.mockResolvedValueOnce({ ok: false, code: "RATE_LIMITED", retryAfterSec: 7_200 });
    render(
      <NotificationEmailCard
        googleEmail={GOOGLE_EMAIL}
        initial={pendingState()}
        isOffline={false}
      />,
    );
    fireEvent.change(screen.getByLabelText("รหัสยืนยัน"), { target: { value: "123456" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "ยืนยัน" }));
    });
    expect(screen.getByRole("alert").textContent).toBe(
      "ใส่รหัสผิดครบ 25 ครั้งต่อวันแล้ว ลองใหม่ได้ใน 2 ชั่วโมง",
    );
  });

  it("disables every button when offline across all three views", () => {
    const { rerender } = render(
      <NotificationEmailCard
        googleEmail={GOOGLE_EMAIL}
        initial={{ address: NEW_EMAIL, pending: null }}
        isOffline={true}
      />,
    );
    for (const btn of screen.getAllByRole("button")) {
      expect((btn as HTMLButtonElement).disabled).toBe(true);
    }

    rerender(
      <NotificationEmailCard
        googleEmail={GOOGLE_EMAIL}
        initial={pendingState({ sendFailed: true })}
        isOffline={true}
      />,
    );
    for (const btn of screen.getAllByRole("button")) {
      expect((btn as HTMLButtonElement).disabled).toBe(true);
    }

    rerender(
      <NotificationEmailCard
        googleEmail={GOOGLE_EMAIL}
        initial={pendingState()}
        isOffline={true}
      />,
    );
    for (const btn of screen.getAllByRole("button")) {
      expect((btn as HTMLButtonElement).disabled).toBe(true);
    }
  });

  it("clears header profile and redirects to login on UNAUTHENTICATED for request, verify, and remove", async () => {
    requestMock.mockResolvedValueOnce({ ok: false, code: "UNAUTHENTICATED" });
    verifyMock.mockResolvedValueOnce({ ok: false, code: "UNAUTHENTICATED" });
    removeMock.mockResolvedValueOnce({ ok: false, code: "UNAUTHENTICATED" });

    // 1. Request
    const { unmount } = render(
      <NotificationEmailCard
        googleEmail={GOOGLE_EMAIL}
        initial={{ address: null, pending: null }}
        isOffline={false}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "เปลี่ยนอีเมล" }));
    fireEvent.change(screen.getByLabelText("อีเมลที่ต้องการรับการแจ้งเตือน"), {
      target: { value: NEW_EMAIL },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "ส่งรหัสยืนยัน" }));
    });
    expect(clearHeaderProfileMock).toHaveBeenCalledTimes(1);
    expect(pushMock).toHaveBeenCalledWith("/login?next=%2Fme%2Fnotifications%3Ftab%3Demail");
    unmount();

    // 2. Verify
    const { unmount: unmount2 } = render(
      <NotificationEmailCard
        googleEmail={GOOGLE_EMAIL}
        initial={pendingState()}
        isOffline={false}
      />,
    );
    fireEvent.change(screen.getByLabelText("รหัสยืนยัน"), { target: { value: "123456" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "ยืนยัน" }));
    });
    expect(clearHeaderProfileMock).toHaveBeenCalledTimes(2);
    expect(pushMock).toHaveBeenCalledTimes(2);
    unmount2();

    // 3. Remove
    render(
      <NotificationEmailCard
        googleEmail={GOOGLE_EMAIL}
        initial={{ address: NEW_EMAIL, pending: null }}
        isOffline={false}
      />,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "กลับไปใช้อีเมล Google" }));
    });
    expect(clearHeaderProfileMock).toHaveBeenCalledTimes(3);
    expect(pushMock).toHaveBeenCalledTimes(3);
  });
});
