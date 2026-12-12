import { describe, expect, it } from "vitest";
import { prToastLabel } from "./pr-label";

describe("prToastLabel", () => {
  it("names the most telling record in two words", () => {
    expect(
      prToastLabel(["best_set_volume", "best_e1rm", "heaviest_weight"]),
    ).toBe("Weight PR");
    expect(prToastLabel(["best_set_reps"])).toBe("Rep PR");
    expect(prToastLabel([])).toBe("New best");
  });
});
