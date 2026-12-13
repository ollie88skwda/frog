import { conditionCountdowns, conditionFindings } from "../../../../packages/core/src/findings/conditions";
import type { Rng } from "../rng";
import { randSessions } from "../findings_common";

const DAY = 86_400_000;
const SLEEP = { id: "m-sleep", name: "Sleep" };
const session = (i: number, w: number, cv: any = null) => ({ sessionId: `s${i}`, startedAt: i * 3 * DAY, conditionValues: cv, sets: [{ exerciseId: "ex1", exerciseName: "Squat", weightKg: w, reps: 5 }, { exerciseId: "ex1", exerciseName: "Squat", weightKg: w - 10, reps: 8 }] });

export default (r: Rng) => {
  const f = { conditionFindings: [] as any[], conditionCountdowns: [] as any[] };
  const add = (k: keyof typeof f, input: unknown, output: unknown) => f[k].push({ input, output });
  const planted = (n: number, hi: number, lo: number, cvNull = 0) => Array.from({ length: n }, (_, i) => { const w = i % 2 === 0; return session(i, w ? hi : lo, i < cvNull ? null : { [SLEEP.id]: w ? 8 : 6 }); });
  // TS test inputs
  for (const s of [planted(20, 110, 95), planted(20, 103, 100), planted(4, 120, 90), planted(10, 120, 90), planted(24, 110, 95, 4), Array.from({ length: 8 }, (_, i) => session(i, 100 + i * 4 + (i < 4 ? 1.5 : 0), { [SLEEP.id]: i < 4 ? 8 : 6 }))])
    add("conditionFindings", [s, [SLEEP]], conditionFindings(s, [SLEEP]));
  let seed = 12345;
  const rand = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
  const metrics = Array.from({ length: 4 }, (_, k) => ({ id: `m${k}`, name: `M${k}` }));
  const nullSess = Array.from({ length: 30 }, (_, i) => { const cv: any = {}; for (const m of metrics) cv[m.id] = Math.round(rand() * 10); const sets: any[] = []; for (let e = 0; e < 6; e++) sets.push({ exerciseId: `ex${e}`, exerciseName: `Ex${e}`, weightKg: 100 * (1 + (rand() - 0.5) * 0.1), reps: 5 }); return { sessionId: `s${i}`, startedAt: i * 3 * DAY, conditionValues: cv, sets }; });
  add("conditionFindings", [nullSess, metrics], conditionFindings(nullSess, metrics));
  for (let i = 0; i < 120; i++) {
    const ms = [{ id: "a", name: "Sleep" }, { id: "b", name: "Carbs" }, { id: "c", name: "Stress" }].slice(0, r.int(1, 3));
    const s = randSessions(r, ms.map((m) => m.id), r.pick([8, 14, 24, 30]));
    add("conditionFindings", [s, ms], conditionFindings(s, ms));
    const s2 = randSessions(r, ms.map((m) => m.id), 8);
    add("conditionCountdowns", [s2, ms], conditionCountdowns(s2, ms));
  }
  return f;
};
