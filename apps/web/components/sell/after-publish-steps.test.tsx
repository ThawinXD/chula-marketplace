import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AfterPublishSteps } from "./after-publish-steps";

describe("AfterPublishSteps", () => {
  afterEach(cleanup);

  it("lists what to do next and links to the email settings", () => {
    render(<AfterPublishSteps expiryEmailOn />);
    expect(screen.getByRole("region", { name: "ต่อไปทำอะไร" })).toBeTruthy();
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    expect(screen.getByText(/เราจะส่งอีเมลเมื่อประกาศหมดอายุ/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "ตั้งค่าอีเมล" }).getAttribute("href")).toBe(
      "/me/notifications?tab=email",
    );
  });

  it("doesn't promise an email the seller turned off", () => {
    render(<AfterPublishSteps expiryEmailOn={false} />);
    expect(screen.queryByText(/เราจะส่งอีเมล/)).toBeNull();
    expect(screen.getByText(/คุณปิดอีเมลเตือนประกาศหมดอายุไว้/)).toBeTruthy();
  });
});
