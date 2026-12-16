import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const pushMock = vi.fn();
const backMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, back: backMock, refresh: vi.fn() }),
}));

import { AuthCard } from "./auth-card";

function googleLinks(name: string): HTMLAnchorElement[] {
  return screen.getAllByRole("link", { name }) as HTMLAnchorElement[];
}

describe("AuthCard", () => {
  beforeEach(() => {
    pushMock.mockReset();
    backMock.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  describe("login", () => {
    it("has one h1, the Google button with the return path, and the legal links", () => {
      render(<AuthCard mode="login" nextPath="/items/abc" />);

      const headings = screen.getAllByRole("heading", { level: 1 });
      expect(headings).toHaveLength(1);
      expect(headings[0]!.textContent).toBe("เข้าสู่ระบบหรือสมัครสมาชิก");

      const [google] = googleLinks("ลงชื่อเข้าใช้ด้วย Google");
      expect(google!.getAttribute("href")).toBe("/api/auth/google/start?next=%2Fitems%2Fabc");

      expect(screen.getByRole("link", { name: "ข้อกำหนดการใช้งาน" }).getAttribute("href")).toBe(
        "/legal/terms",
      );
      expect(screen.getByRole("link", { name: "ประกาศความเป็นส่วนตัว" }).getAttribute("href")).toBe(
        "/legal/privacy",
      );
      expect(
        screen.getByRole("link", { name: "ดูประกาศต่อโดยไม่เข้าสู่ระบบ" }).getAttribute("href"),
      ).toBe("/");
      expect(screen.getByRole("link", { name: "← กลับไปดูประกาศ" }).getAttribute("href")).toBe("/");
      expect(screen.queryByRole("alert")).toBeNull();
    });

    it("drops an unsafe return path", () => {
      render(<AuthCard mode="login" nextPath="//evil.example" />);
      const [google] = googleLinks("ลงชื่อเข้าใช้ด้วย Google");
      expect(google!.getAttribute("href")).toBe("/api/auth/google/start?next=%2F");
    });

    it("shows the Chula-only error and offers to choose another account", () => {
      render(<AuthCard mode="login" errorCode="CHULA_ACCOUNT_REQUIRED" />);

      expect(screen.getByRole("alert").textContent).toContain(
        "ตลาดหอเปิดให้เฉพาะบัญชี @student.chula.ac.th",
      );
      expect(googleLinks("เลือกบัญชีอื่น")).toHaveLength(1);
      expect(screen.queryByRole("link", { name: "ลงชื่อเข้าใช้ด้วย Google" })).toBeNull();
    });

    it("keeps the normal Google label for errors where retrying the same account can work", () => {
      render(<AuthCard mode="login" errorCode="UNAUTHENTICATED" />);

      expect(screen.getByRole("alert").textContent).toContain("เข้าสู่ระบบไม่สำเร็จ");
      expect(googleLinks("ลงชื่อเข้าใช้ด้วย Google")).toHaveLength(1);
    });

    it("close button goes to the listings when there is no previous page on this site", async () => {
      const user = userEvent.setup();
      render(<AuthCard mode="login" />);

      await user.click(screen.getByRole("button", { name: "ปิด" }));
      expect(pushMock).toHaveBeenCalledWith("/");
      expect(backMock).not.toHaveBeenCalled();
    });
  });

  describe("signup", () => {
    it("shows the two-step explainer with the sign-up Google button and a login link", () => {
      render(<AuthCard mode="signup" nextPath="/sell" />);

      expect(screen.getByRole("heading", { name: "สมัครง่าย ๆ ใน 2 ขั้นตอน" })).toBeTruthy();
      expect(screen.getByText("เลือกบัญชี Google")).toBeTruthy();
      expect(screen.getByText("อ่านและรับทราบข้อตกลง")).toBeTruthy();

      const data = screen.getByRole("region", { name: "ข้อมูลที่เราได้รับจาก Google" });
      expect(within(data).getByText("ชื่อและรูปโปรไฟล์ แสดงบนประกาศของคุณ")).toBeTruthy();
      expect(screen.getByText("นิสิตจุฬาฯ ยืนยันแล้ว")).toBeTruthy();

      const [signupGoogle] = googleLinks("สมัครใช้งานด้วย Google");
      expect(signupGoogle!.getAttribute("href")).toBe("/api/auth/google/start?next=%2Fsell");

      expect(screen.getByRole("link", { name: "เข้าสู่ระบบ" }).getAttribute("href")).toBe(
        "/login?next=%2Fsell",
      );
    });

    it("renders the desktop login card too, for the lg layout", () => {
      render(<AuthCard mode="signup" />);

      const titles = screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent);
      expect(titles).toEqual(["สมัครสมาชิก", "เข้าสู่ระบบหรือสมัครสมาชิก"]);
      expect(googleLinks("ลงชื่อเข้าใช้ด้วย Google")).toHaveLength(1);
      expect(screen.getByRole("link", { name: "เข้าสู่ระบบ" }).getAttribute("href")).toBe("/login");
    });

    it("uses “choose another account” on both layouts after a Chula-only error", () => {
      render(<AuthCard mode="signup" errorCode="CHULA_ACCOUNT_REQUIRED" />);

      expect(googleLinks("เลือกบัญชีอื่น")).toHaveLength(2);
      expect(screen.getAllByRole("alert")).toHaveLength(2);
    });

    it("back button goes to the listings when there is no previous page on this site", async () => {
      const user = userEvent.setup();
      render(<AuthCard mode="signup" />);

      await user.click(screen.getByRole("button", { name: "ย้อนกลับ" }));
      expect(pushMock).toHaveBeenCalledWith("/");
    });
  });
});
