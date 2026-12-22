import { describe, expect, it } from "vitest";
import { tabFor } from "./nav";

describe("tabFor", () => {
  it.each([
    ["/", "/"],
    ["/session/abc", "/"],
    ["/routines/abc/edit", "/plan"],
    ["/exercises/abc", "/plan"],
    ["/trainer", "/plan"],
    ["/history/abc", "/history"],
    ["/calendar", "/history"],
    ["/import", "/history"],
    ["/stats/monthly", "/progress"],
    ["/measures", "/progress"],
    ["/you/rules", "/you"],
    ["/changelog", "/you"],
    ["/nope", null],
  ])("%s belongs to %s", (path, tab) => {
    expect(tabFor(path)).toBe(tab);
  });
});
