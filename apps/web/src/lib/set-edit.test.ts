import type { LoggedSet } from "@frog/core";
import { describe, expect, it } from "vitest";
import { draftOf, patchFor } from "./set-edit";

const u = { unit: "lb", distanceUnit: "km" } as const;
const set = {
  id: "a",
  setNo: 0,
  setType: "normal",
  weightKg: 60.7,
  reps: 8,
  durationSec: null,
  distanceM: null,
  rir: null,
  rirMin: 2,
  rirMax: 3,
  rpe: null,
  note: null,
  restSec: null,
  side: null,
} as LoggedSet;
const edit = (p: object, s = set) =>
  patchFor(s, { ...draftOf(s, u), ...p }, "weight_reps", u);

describe("patchFor", () => {
  it("writes nothing for an untouched set", () => {
    expect(edit({})).toEqual({ patch: null });
  });
  it("leaves the stored weight alone when only reps change", () => {
    expect(edit({ reps: "9" })).toEqual({ patch: { reps: 9 } });
  });
  it("stores pounds as kilograms", () => {
    const r = edit({ weight: "100" });
    expect("patch" in r && r.patch?.weightKg).toBeCloseTo(45.36, 2);
  });
  it("accepts one RIR or a range, in either order, and clears it", () => {
    expect(edit({ rir: "1" })).toEqual({
      patch: { rir: null, rirMin: 1, rirMax: 1 },
    });
    expect(edit({ rir: "3-1" })).toEqual({
      patch: { rir: null, rirMin: 1, rirMax: 3 },
    });
    expect(edit({ rir: "" })).toEqual({
      patch: { rir: null, rirMin: null, rirMax: null },
    });
  });
  it("refuses text, partial reps and an emptied rep count", () => {
    for (const p of [
      { weight: "12x" },
      { reps: "2.5" },
      { reps: "" },
      { reps: "0" },
      { rir: "hard" },
    ])
      expect(edit(p)).toHaveProperty("error");
  });
});
