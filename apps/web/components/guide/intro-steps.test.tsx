import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useSyncExternalStore } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { routerReplace } = vi.hoisted(() => ({ routerReplace: vi.fn() }));

// Like Next, useSearchParams follows window.history: pushState, replaceState and Back.
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: routerReplace }),
  useSearchParams: () => {
    const search = useSyncExternalStore(
      (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      () => window.location.search,
    );
    return new URLSearchParams(search);
  },
}));
vi.mock("@/components/layout/site-banner", () => ({ SiteBanner: () => null }));

import { IntroSteps } from "./intro-steps";

const click = (name: string) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));
const heading = () => screen.getByRole("heading", { level: 1 }).textContent;

describe("IntroSteps", () => {
  beforeEach(() => {
    routerReplace.mockReset();
    window.history.replaceState(null, "", "/welcome/intro?next=%2Fitems%2Fabc");
    for (const method of ["pushState", "replaceState"] as const) {
      const original = History.prototype[method];
      vi.spyOn(window.history, method).mockImplementation((...args) => {
        original.apply(window.history, args);
        notify();
      });
    }
    window.addEventListener("popstate", notify);
  });

  afterEach(() => {
    cleanup();
    window.removeEventListener("popstate", notify);
    vi.restoreAllMocks();
  });

  it("goes forward and back through the steps, then opens the page the user came from", async () => {
    render(<IntroSteps />);
    expect(heading()).toBe("ซื้อของ");
    expect(screen.queryByRole("button", { name: "ย้อนกลับ" })).toBeNull();

    await click("ต่อไป");
    expect(heading()).toBe("ขายของ");
    expect(document.activeElement?.textContent).toBe("ขายของ");

    await click("ย้อนกลับ");
    await waitFor(() => expect(heading()).toBe("ซื้อของ"));

    await click("ต่อไป");
    await click("ต่อไป");
    expect(heading()).toBe("ตั้งค่าที่ควรรู้");
    expect(screen.queryByRole("button", { name: "ข้าม" })).toBeNull();
    expect(routerReplace).not.toHaveBeenCalled();

    await click("เริ่มใช้งาน");
    expect(routerReplace).toHaveBeenCalledWith("/items/abc");
  });

  it("goes back a step when the browser's Back is used", async () => {
    render(<IntroSteps />);
    await click("ต่อไป");
    act(() => window.history.back());
    await waitFor(() => expect(heading()).toBe("ซื้อของ"));
  });

  it("goes back from a step that was opened from its URL", async () => {
    window.history.replaceState(null, "", "/welcome/intro?step=3");
    render(<IntroSteps />);
    expect(heading()).toBe("ตั้งค่าที่ควรรู้");
    await click("ย้อนกลับ");
    expect(heading()).toBe("ขายของ");
  });

  it("skips to the page the user came from, and never to another site", async () => {
    render(<IntroSteps />);
    await click("ข้าม");
    expect(routerReplace).toHaveBeenLastCalledWith("/items/abc");

    act(() => window.history.replaceState(null, "", "/welcome/intro?next=%2F%2Fevil.example&step=9"));
    expect(heading()).toBe("ซื้อของ");
    await click("ข้าม");
    expect(routerReplace).toHaveBeenLastCalledWith("/");
  });
});
