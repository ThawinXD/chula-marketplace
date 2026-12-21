import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StatusProvider } from "@/components/layout/status-provider";
import { RefreshOnReturn } from "./refresh-on-return";

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

let visibility: DocumentVisibilityState = "visible";
const MIN = 60_000;

function setVisibility(state: DocumentVisibilityState) {
  visibility = state;
  document.dispatchEvent(new Event("visibilitychange"));
}

function pageTransition(type: "pagehide" | "pageshow", persisted: boolean) {
  const e = new Event(type) as Event & { persisted: boolean };
  Object.defineProperty(e, "persisted", { value: persisted });
  window.dispatchEvent(e);
}

beforeEach(() => {
  vi.useFakeTimers();
  visibility = "visible";
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => visibility });
  router.refresh.mockClear();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("RefreshOnReturn", () => {
  it("refreshes when the tab comes back after 5 minutes or more, then once more for the rebuilt page", () => {
    render(<RefreshOnReturn />);

    act(() => setVisibility("hidden"));
    act(() => vi.advanceTimersByTime(6 * MIN));
    act(() => setVisibility("visible"));
    expect(router.refresh).toHaveBeenCalledTimes(1);

    act(() => vi.advanceTimersByTime(3_000));
    expect(router.refresh).toHaveBeenCalledTimes(2);
  });

  it("does nothing after a short absence", () => {
    render(<RefreshOnReturn />);

    act(() => setVisibility("hidden"));
    act(() => vi.advanceTimersByTime(4 * MIN));
    act(() => setVisibility("visible"));
    act(() => vi.advanceTimersByTime(10_000));
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it("refreshes a page the browser restores from its back/forward cache after a long time", () => {
    render(<RefreshOnReturn />);

    act(() => pageTransition("pagehide", true));
    act(() => vi.advanceTimersByTime(30 * MIN));
    act(() => pageTransition("pageshow", true));
    act(() => setVisibility("visible"));
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it("stops listening when the page unmounts", () => {
    const { unmount } = render(<RefreshOnReturn />);
    act(() => setVisibility("hidden"));
    unmount();
    act(() => vi.advanceTimersByTime(10 * MIN));
    act(() => setVisibility("visible"));
    expect(router.refresh).not.toHaveBeenCalled();
  });
});

describe("RefreshOnReturn on a stale cached page", () => {
  const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

  it("refreshes once, a few seconds after load, when the cached copy is more than 90 seconds old", () => {
    render(<RefreshOnReturn renderedAt={ago(2 * 60 * MIN)} />);
    expect(router.refresh).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(3_000));
    expect(router.refresh).toHaveBeenCalledTimes(1);

    act(() => vi.advanceTimersByTime(60_000));
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it("leaves a fresh copy alone", () => {
    render(<RefreshOnReturn renderedAt={ago(30_000)} />);
    act(() => vi.advanceTimersByTime(10_000));
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it("never refreshes twice for the same stale copy, so a down home server can't cause a loop", () => {
    const stale = ago(3 * 60 * MIN);
    const first = render(<RefreshOnReturn renderedAt={stale} />);
    act(() => vi.advanceTimersByTime(3_000));
    first.unmount();

    // The refresh came back with the same copy (the rebuild failed), and the page mounts it again.
    render(<RefreshOnReturn renderedAt={stale} />);
    act(() => vi.advanceTimersByTime(10_000));
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it("does nothing without a render time", () => {
    render(<RefreshOnReturn renderedAt={null} />);
    act(() => vi.advanceTimersByTime(10_000));
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it("fires only one refresh on tab return when twoStepSwr is false, and skips refresh while offline", () => {
    const { rerender } = render(<RefreshOnReturn twoStepSwr={false} />);

    act(() => setVisibility("hidden"));
    act(() => vi.advanceTimersByTime(6 * MIN));
    act(() => setVisibility("visible"));
    expect(router.refresh).toHaveBeenCalledTimes(1);

    act(() => vi.advanceTimersByTime(5_000));
    expect(router.refresh).toHaveBeenCalledTimes(1);

    rerender(
      <StatusProvider maintenanceBanner="ปิดปรับปรุงชั่วคราว">
        <RefreshOnReturn renderedAt={ago(2 * 60 * MIN)} twoStepSwr={false} />
      </StatusProvider>,
    );
    act(() => setVisibility("hidden"));
    act(() => vi.advanceTimersByTime(6 * MIN));
    act(() => setVisibility("visible"));
    act(() => vi.advanceTimersByTime(5_000));
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });
});
