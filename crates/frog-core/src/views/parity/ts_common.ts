// Builds recordsData()-shaped history from the demo tables (mirrors convex sessions:historyPage) for the parity generators.
import { readFileSync } from "node:fs";
export const tables = JSON.parse(readFileSync(new URL("./fixtures/demo.UTC.json", import.meta.url), "utf8"));
const bySetNoSide = (a: any, b: any) => a.setNo - b.setNo || (a.side === "right" ? 1 : 0) - (b.side === "right" ? 1 : 0) || a.createdAt - b.createdAt;
export function history() {
  const ex = new Map<string, any>(tables.exercises.map((e: any) => [e.id, e]));
  const blocksBy = new Map<string, any[]>(), setsBy = new Map<string, any[]>();
  for (const b of tables.sessionExercises) (blocksBy.get(b.sessionId) ?? blocksBy.set(b.sessionId, []).get(b.sessionId)!).push(b);
  for (const s of tables.setLogs) (setsBy.get(s.sessionExerciseId) ?? setsBy.set(s.sessionExerciseId, []).get(s.sessionExerciseId)!).push(s);
  return tables.sessions.map((s: any) => ({
    sessionId: s.id, startedAt: s.startedAt, endedAt: s.endedAt, pausedMs: s.pausedMs, conditionValues: s.conditionValues,
    exercises: (blocksBy.get(s.id) ?? []).sort((a, b) => a.orderIndex - b.orderIndex).map((b: any) => ({
      exerciseId: b.exerciseId, exerciseName: ex.get(b.exerciseId)?.name ?? "", exerciseType: ex.get(b.exerciseId)?.exerciseType ?? "weight_reps",
      sets: (setsBy.get(b.id) ?? []).sort(bySetNoSide).map((sl: any) => ({ setNo: sl.setNo, side: sl.side ?? null, setType: sl.setType, weightKg: sl.weightKg, reps: sl.reps, durationSec: sl.durationSec, distanceM: sl.distanceM, rir: sl.rir, rirMin: sl.rirMin, rirMax: sl.rirMax, rpe: sl.rpe })),
    })),
  }));
}
export function muscleMap() {
  const m = new Map<string, { targets: any }>();
  for (const e of tables.exercises) m.set(e.id, { targets: e.muscleTargets });
  return m;
}
