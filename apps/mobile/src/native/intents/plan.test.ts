import { expect, test } from "bun:test";
import { buildWidgetPlan } from "./plan";
import type { SessionView } from "../../engine/types";

const view = (prefillRir: number | null, plannedRirMin: number | null): SessionView => ({
  session: { id: "s1", startedAt: 1000 },
  units: { weight: "kg" },
  blocks: [{
    id: "b1", exercise: { name: "Squat", exerciseType: "weight_reps", laterality: "bilateral" },
    sets: [], ghost: [], planned: [{ setNo: 0, setType: "normal", weightKg: 100, repsMin: 5, repsMax: 5, rirMin: plannedRirMin, rirMax: plannedRirMin }],
    prefill: { setNo: 0, setType: "normal", weightKg: 100, reps: 5, rir: prefillRir, rirSource: prefillRir == null ? undefined : "session", source: "last-set", done: 0, of: 1 },
  }],
} as unknown as SessionView);

test("widget plan carries the prefilled RIR next to weight x reps", () => {
  const plan = buildWidgetPlan(view(2, 1), { enabled: true, now: 1 });
  expect(plan.slots[0]).toMatchObject({ weight: 100, reps: 5, rir: 2 });
  expect(JSON.parse(JSON.stringify(plan)).slots[0].rir).toBe(2);
});
test("widget plan falls back to the routine target and clamps to 0..5", () => {
  expect(buildWidgetPlan(view(null, 3), { enabled: true }).slots[0]!.rir).toBe(3);
  expect(buildWidgetPlan(view(9, null), { enabled: true }).slots[0]!.rir).toBe(5);
});
