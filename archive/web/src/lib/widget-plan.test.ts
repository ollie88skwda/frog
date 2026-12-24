import { describe, expect, it } from "vitest";
import {
  buildWidgetPlan,
  pendingToSetInput,
  type WidgetBlock,
} from "./widget-plan";

const logged = (setNo: number, weightKg: number, reps: number) => ({
  id: `s${setNo}`,
  setNo,
  setType: "normal",
  weightKg,
  reps,
  durationSec: null,
  distanceM: null,
  rir: null,
  rirMin: null,
  rirMax: null,
  rpe: null,
  note: null,
  restSec: null,
  side: null,
});

const block = (over: Partial<WidgetBlock>): WidgetBlock => ({
  seId: "a",
  name: "Bench press",
  exerciseType: "weight_reps",
  unilateral: false,
  committed: [],
  seeds: [],
  ghost: [],
  ...over,
});

describe("buildWidgetPlan", () => {
  it("offers the open sets, prefilled like the logger, from the active exercise", () => {
    const plan = buildWidgetPlan({
      sessionId: "x",
      unit: "kg",
      activeSeId: "b",
      now: 1,
      blocks: [
        block({ seId: "a", name: "Squat" }),
        block({
          seId: "b",
          committed: [logged(0, 80, 8)],
          seeds: [
            { setType: "normal", weightKg: 80, reps: 8 },
            { setType: "normal", weightKg: 80, reps: 8 },
            { setType: "normal", weightKg: null, reps: null },
          ],
          ghost: [
            { weightKg: 82.5, reps: 8 },
            { weightKg: 85, reps: 6 },
          ],
        }),
      ],
    });
    expect(plan.loggedCount).toBe(1);
    // Bench sets 2 and 3 first (last time at that position), then squat.
    expect(
      plan.slots.map((s) => [s.seId, s.setNo, s.setIndex, s.weight, s.reps]),
    ).toEqual([
      ["b", 1, 2, 85, 6],
      ["b", 2, 3, 85, 6],
      ["a", 0, 1, null, null],
    ]);
    expect(plan.slots[0]).toMatchObject({
      setCount: 3,
      weightStep: 2.5,
      supported: true,
      source: "last",
    });
  });

  it("uses the lb plate step and carries the previous set when there is no history", () => {
    const plan = buildWidgetPlan({
      sessionId: "x",
      unit: "lb",
      activeSeId: null,
      blocks: [
        block({
          committed: [logged(0, 45.359237, 10)],
          seeds: [
            { setType: "normal", weightKg: null, reps: null },
            { setType: "normal", weightKg: null, reps: null },
          ],
        }),
      ],
    });
    expect(plan.slots).toHaveLength(1);
    expect(plan.slots[0]).toMatchObject({
      weight: 100,
      reps: 10,
      weightStep: 5,
      source: "carry",
    });
  });

  it("marks per-side and timed sets as app-only", () => {
    const plan = buildWidgetPlan({
      sessionId: "x",
      unit: "kg",
      activeSeId: null,
      blocks: [
        block({ seId: "u", unilateral: true }),
        block({ seId: "p", exerciseType: "duration" }),
        block({ seId: "bw", exerciseType: "bodyweight_reps" }),
      ],
    });
    expect(plan.slots.map((s) => [s.seId, s.supported, s.hasWeight])).toEqual([
      ["u", false, true],
      ["p", false, false],
      ["bw", true, false],
    ]);
  });
});

describe("pendingToSetInput", () => {
  it("converts the display unit back to kg", () => {
    const row = pendingToSetInput({
      id: "i",
      sessionId: "x",
      seId: "a",
      setNo: 1,
      weight: 100,
      reps: 5,
      unit: "lb",
      setType: "normal",
      loggedAt: 0,
    });
    expect(row.weightKg).toBeCloseTo(45.359, 3);
    expect(row).toMatchObject({ reps: 5, setType: "normal", side: null });
  });
});
