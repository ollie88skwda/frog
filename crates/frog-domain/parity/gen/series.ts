import { overRepCapExercises, rirStatsByExercise, sessionTopsByExercise, sessionVolumeByExercise } from "../../../../packages/core/src/findings/series";
import type { Rng } from "../rng";
import { randSessions } from "../findings_common";

const DAY = 86_400_000;
const mapOut = (m: Map<string, unknown>) => [...m.entries()];

export default (r: Rng) => {
  const f = { sessionTopsByExercise: [] as any[], overRepCapExercises: [] as any[], sessionVolumeByExercise: [] as any[], rirStatsByExercise: [] as any[] };
  const add = (k: keyof typeof f, input: unknown, output: unknown) => f[k].push({ input, output });
  // TS-test-shaped inputs (recommendations.test.ts session helper)
  const mk = (i: number, sets: any[]) => ({ sessionId: `s${i}`, startedAt: i * 3 * DAY, conditionValues: null, sets: sets.map((s) => ({ exerciseId: "ex1", exerciseName: "Squat", weightKg: s.weightKg, reps: s.reps, setType: s.setType ?? null, rir: s.rir ?? null, rirMin: s.rirMin ?? null, rirMax: s.rirMax ?? null })) });
  const lift = (w: number, reps = 5, extra: any = {}) => ({ weightKg: w, reps, ...extra });
  const t1 = [mk(0, [lift(100, 5, { setType: "warmup", rirMin: 5, rirMax: 5 }), lift(120, 5, { rir: 2 })]), mk(1, [lift(120, 5, { rirMin: 1, rirMax: 3 })]), mk(2, [lift(120, 5, { rir: 4 })])];
  const t2 = [0, 1, 2].map((i) => mk(i, [lift(30, 8, { rirMin: 2, rirMax: 2 }), lift(30, 8, { rirMin: 2, rirMax: 2 })]));
  const t3 = [mk(0, [lift(100, 5, { rirMin: 2, rirMax: 2 })]), mk(1, [lift(100, 5, { rirMin: 2, rirMax: 2 })])];
  const t4 = [mk(0, [lift(100, 5, { setType: "warmup" }), lift(100, 5), lift(90, 8)]), mk(1, [lift(120, 3)])];
  for (const s of [t1, t2, t3, t4, [], [mk(0, [lift(10, 15), lift(10, 15)])]]) {
    add("sessionTopsByExercise", s, mapOut(sessionTopsByExercise(s)));
    add("overRepCapExercises", s, mapOut(overRepCapExercises(s)));
    add("sessionVolumeByExercise", s, mapOut(sessionVolumeByExercise(s)));
    add("rirStatsByExercise", [s, "ex1"], rirStatsByExercise(s, "ex1"));
  }
  for (let i = 0; i < 250; i++) {
    const s = randSessions(r, [], 12);
    add("sessionTopsByExercise", s, mapOut(sessionTopsByExercise(s)));
    add("overRepCapExercises", s, mapOut(overRepCapExercises(s)));
    add("sessionVolumeByExercise", s, mapOut(sessionVolumeByExercise(s)));
    const ex = r.pick(["ex1", "ex2", "ex3", "nope"]);
    add("rirStatsByExercise", [s, ex], rirStatsByExercise(s, ex));
  }
  return f;
};
