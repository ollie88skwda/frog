import { expect, test } from "bun:test";
import { widgetPath } from "./link";

test("B2: widget and Live Activity links open the running workout, else Today", () => {
  for (const u of [
    "com.olivernguyen.frog://widget/today",
    "com.olivernguyen.frog://widget/session/old",
    "frog://widget/session/old",
    "/widget/today",
    "widget/today",
  ]) {
    expect(widgetPath(u, () => "s1")).toBe("/session?id=s1");
    expect(widgetPath(u, () => null)).toBe("/");
    expect(
      widgetPath(u, () => {
        throw new Error("signed out");
      }),
    ).toBe("/");
  }
});
test("other links are left alone", () => {
  for (const u of [
    "frog://history/abc",
    "/plan",
    "https://frog.olivernguyen.com/widgets",
  ])
    expect(widgetPath(u, () => "s1")).toBe(u);
});
