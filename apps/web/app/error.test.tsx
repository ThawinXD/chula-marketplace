import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import AppError from "./error";

vi.mock("@/components/layout/marketplace-shell", () => ({
  MarketplaceShell: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/layout/mobile-page-search", () => ({
  MobilePageSearch: () => null,
}));

describe("AppError boundary", () => {
  afterEach(cleanup);

  it("invokes Next.js retry callback and falls back to reset when retry is unavailable", async () => {
    const user = userEvent.setup();
    const retry = vi.fn();
    const reset = vi.fn();

    render(<AppError error={{ digest: "abc-123" }} retry={retry} reset={reset} />);

    expect(screen.getByText(/abc-123/)).toBeTruthy();
    await user.click(screen.getAllByRole("button", { name: "ลองใหม่" })[0]!);
    expect(retry).toHaveBeenCalledTimes(1);
    expect(reset).not.toHaveBeenCalled();

    cleanup();
    const fallbackReset = vi.fn();
    render(
      <AppError
        error="plain-string-error"
        retry={undefined as unknown as () => void}
        reset={fallbackReset}
      />,
    );
    await user.click(screen.getAllByRole("button", { name: "ลองใหม่" })[0]!);
    expect(fallbackReset).toHaveBeenCalledTimes(1);
  });
});
