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

const g = (weightKg: number, reps = 5) => ({ weightKg, reps, rir: 1 });
const p = (setNo: number, setType = "normal") => ({ setNo, setType, weightKg: 95, repsMin: 5, repsMax: 5, rirMin: 2, rirMax: 2 });
const four = (ghost: object[], planned = [0, 1, 2, 3].map((n) => p(n)), prefill: object = {}) => {
  const v = view(2, 2);
  Object.assign(v.blocks[0]!, { ghost, planned, prefill: { setNo: 0, setType: "normal", weightKg: ghost.length ? 100 : 95, reps: 5, rir: 1, source: "ghost", done: 0, of: planned.filter((x) => x.setType !== "warmup").length, ...prefill } });
  return buildWidgetPlan(v, { enabled: true }).slots;
};
test("A5: every open set shows last time's matching set, never the routine's 95", () => {
  const s = four([g(100), g(97.5, 6), g(95), g(92.5)]);
  expect(s.map((x) => x.weight)).toEqual([100, 97.5, 95, 92.5]);
  expect(s[1]).toMatchObject({ reps: 6, rir: 1, last: "97.5 × 6" });
  expect(four([g(100), g(97.5)]).map((x) => x.weight)).toEqual([100, 97.5, 97.5, 97.5]);
});
test("A5: a warm-up does not use up a last-time set; no history shows the routine's own target", () => {
  const s = four([g(100), g(90)], [p(0, "warmup"), p(1), p(2)], { setType: "warmup", weightKg: 40 });
  expect(s.map((x) => x.weight)).toEqual([40, 100, 90]);
  expect(four([]).map((x) => x.weight)).toEqual([95, 95, 95, 95]);
});

test("F3: after a mid-exercise swap the lock screen moves on to the new lift", () => {
  const v = view(2, 2);
  const b = v.blocks[0]!;
  const set = (setNo: number) => ({ id: `s${setNo}`, setNo, setType: "normal", side: null, createdAt: 1 });
  Object.assign(b, { routineExerciseId: "r1", sets: [set(0), set(1)] });
  v.blocks.push({ ...b, id: "b2", exercise: { ...b.exercise, name: "Leg Press" }, sets: [], ghost: [], planned: [{ ...p(0), weightKg: null }], prefill: { ...b.prefill, weightKg: null, of: 1 } } as never);
  const s = buildWidgetPlan(v, { enabled: true }).slots;
  expect(s.map((x) => [x.exercise, x.weight])).toEqual([["Leg Press", null]]);
});

test("H2: warm-ups logged in the workout do not use up planned sets on the lock screen", () => {
  const v = view(2, 2);
  const set = (setNo: number, setType: string) => ({ id: `s${setNo}`, setNo, setType, side: null, createdAt: 1 });
  Object.assign(v.blocks[0]!, { ghost: [g(100), g(97.5), g(95), g(92.5)], planned: [p(0, "warmup"), p(1), p(2), p(3), p(4)], sets: [set(0, "warmup"), set(1, "warmup"), set(2, "normal")],
    prefill: { setNo: 3, setType: "normal", weightKg: 100, reps: 5, rir: 1, source: "last-set", done: 3, of: 4 } });
  const s = buildWidgetPlan(v, { enabled: true }).slots;
  expect(s.map((x) => [x.setNo, x.setType, x.last])).toEqual([[3, "normal", "97.5 × 5"], [4, "normal", "95 × 5"], [5, "normal", "92.5 × 5"]]);
});
