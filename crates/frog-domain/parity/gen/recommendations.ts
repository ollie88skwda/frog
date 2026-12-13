import { recommendationsForExercise } from "../../../../packages/core/src/findings/recommendations";
import { progressionFindings } from "../../../../packages/core/src/findings/teaser";
import type { Rng } from "../rng";
import { randSessions } from "../findings_common";

const DAY = 86_400_000;
const mk = (i: number, sets: any[]) => ({ sessionId: `s${i}`, startedAt: i * 3 * DAY, conditionValues: null, sets: sets.map((s) => ({ exerciseId: "ex1", exerciseName: "Squat", weightKg: s.weightKg, reps: s.reps, setType: s.setType ?? null, rir: s.rir ?? null, rirMin: s.rirMin ?? null, rirMax: s.rirMax ?? null })) });
const lift = (w: number, reps = 5, extra: any = {}) => ({ weightKg: w, reps, ...extra });

export default (r: Rng) => {
  const f = { recommendationsForExercise: [] as any[] };
  // input: [exerciseId, sessions, trend]
  const add = (ex: string, sessions: any[]) => {
    for (const t of progressionFindings(sessions).trends) f.recommendationsForExercise.push({ input: [ex, sessions, t], output: recommendationsForExercise(ex, sessions, t) });
  };
  const pairs = (ps: [number, number][]) => ps.map(([w, rp], i) => mk(i, [lift(w, rp)]));
  const tests = [
    Array.from({ length: 8 }, (_, i) => mk(i, [lift(100 + i * 5, 5, { rirMin: 2, rirMax: 3 })])),
    [...Array.from({ length: 8 }, (_, i) => mk(i, [lift(100 + i * 5, 5, { rirMin: 2, rirMax: 3 })])), mk(8, [lift(500, 5, { rirMin: 2, rirMax: 3 })])],
    Array.from({ length: 8 }, (_, i) => mk(i, [lift(100), lift(100)])),
    pairs([[100, 5], [103, 4], [106, 3], [109, 2], [112, 1], [100, 5], [103, 4], [112, 1]]),
    pairs([[112.5, 1], [109.375, 2], [106.25, 3], [103.125, 4], [100, 5], [96.875, 6], [93.75, 7], [90.625, 8]]),
    Array.from({ length: 5 }, (_, i) => mk(i, [lift(100), lift(100)])),
    [mk(0, [lift(100, 5, { rirMin: 2, rirMax: 2 })]), ...Array.from({ length: 7 }, (_, i) => mk(i + 1, [lift(100)]))],
    Array.from({ length: 8 }, (_, i) => mk(i, [lift(100, 5, { rirMin: 2, rirMax: 3 })])),
    Array.from({ length: 8 }, (_, i) => mk(i, [lift(150 - i * 10)])),
  ];
  for (const s of tests) add("ex1", s);
  for (let i = 0; i < 400; i++) {
    const s = randSessions(r, [], 16);
    add(r.pick(["ex1", "ex1", "ex2", "ex3"]), s);
  }
  return f;
};
