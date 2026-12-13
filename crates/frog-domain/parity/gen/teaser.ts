import { progressionFindings } from "../../../../packages/core/src/findings/teaser";
import type { Rng } from "../rng";
import { randSessions } from "../findings_common";

const DAY = 86_400_000;
const session = (i: number, w: number, extra: any = {}) => ({ sessionId: `s${i}`, startedAt: i * 3 * DAY, conditionValues: null, sets: [{ exerciseId: "ex1", exerciseName: "Squat", weightKg: w, reps: 5 }, { exerciseId: "ex1", exerciseName: "Squat", weightKg: w - 10, reps: 8 }], ...extra });

export default (r: Rng) => {
  const f = { progressionFindings: [] as any[] };
  const add = (input: unknown, output: unknown) => f.progressionFindings.push({ input, output });
  const ser = (ws: number[]) => ws.map((w, i) => session(i, w));
  const cases: any[] = [
    Array.from({ length: 8 }, (_, i) => session(i, 100 + i * 5)), ser([100, 95, 97, 99, 100, 99, 112]), ser([100, 104, 108, 112, 94]),
    [...Array.from({ length: 10 }, (_, i) => session(i, 100 + i * 2)), ...[110, 110, 110, 95].map((w, i) => ({ ...session(100 + i, w), startedAt: (27 + 21 + i * 3) * DAY }))],
    [...Array.from({ length: 10 }, (_, i) => session(i, 100 + i * 3.5)), ...[132, 131, 132, 131, 132].map((w, i) => ({ ...session(100 + i, w), startedAt: (27 + 21 + i * 3) * DAY }))],
    [...Array.from({ length: 10 }, (_, i) => session(i, 100 + i * 3.5)), { ...session(100, 130), startedAt: 48 * DAY }],
    ser([100, 101, 102, 104, 106]), ser([100, 100, 99, 98, 97, 96, 95, 94]), ser([100, 99, 97, 95, 93, 91, 89, 87]),
    Array.from({ length: 3 }, (_, i) => { const s = session(i, 100 + i * 5); s.sets.push(...[1, 2, 3].map(() => ({ exerciseId: "ex2", exerciseName: "Lateral raise", weightKg: 10, reps: 15 }))); return s; }),
    Array.from({ length: 3 }, (_, i) => { const s = session(i, 100 + i * 5); s.sets.push({ exerciseId: "ex1", exerciseName: "Squat", weightKg: 60, reps: 15 }); return s; }),
    ser([100]), ser([100, 110]), ser([100, 110, 120]), ser([100, 110, 120, 130]), ser([100, 110, 120, 130, 140]), Array.from({ length: 8 }, (_, i) => session(i, 100)), [],
  ];
  for (const c of cases) add(c, progressionFindings(c));
  for (let i = 0; i < 350; i++) { const s = randSessions(r, [], 18); add(s, progressionFindings(s)); }
  return f;
};
