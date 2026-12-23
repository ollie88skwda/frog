import { expect, test } from "bun:test";
import type { SessionBlockView } from "../../engine";
import { bestE1rmKg } from "./model";

const block = (...sets: object[]) => ({ sets: sets.map((s) => ({ setType: "normal", rir: null, rirMin: null, rirMax: null, ...s })) }) as unknown as SessionBlockView;

test("the workout's estimated max follows the engine's rule", () => {
  // 102.5 x 6 with 3 left is 9 reps in total: 131.8, shown as 132 like the lift's own page
  expect(bestE1rmKg(block({ weightKg: 102.5, reps: 6, rir: 3, rirMin: 3, rirMax: 3 }))).toBe(132);
  expect(bestE1rmKg(block({ weightKg: 100, reps: 5 }))).toBe(112.5);
  expect(bestE1rmKg(block({ weightKg: 62.5, reps: 15, rir: 2 }))).toBeNull();
  expect(bestE1rmKg(block({ weightKg: 60, reps: 5, setType: "warmup" }))).toBeNull();
});
