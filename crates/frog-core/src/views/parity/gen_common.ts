// Shared TS-side builders for the WP4 parity generators (mirror recordsData()/coach input assembly).
import { readFileSync } from "node:fs";
export const loadTables = (tz = "UTC") => JSON.parse(readFileSync(new URL(`./fixtures/demo.${tz.replace("/", "_")}.json`, import.meta.url), "utf8"));
const sideRank = (s: string | null) => (s === "right" ? 1 : 0);
export function setsOfBlock(t: any, id: string) {
  return t.setLogs.filter((s: any) => s.sessionExerciseId === id && s.deletedAt == null)
    .sort((a: any, b: any) => a.setNo - b.setNo || sideRank(a.side) - sideRank(b.side) || a.createdAt - b.createdAt);
}
export function blocksOf(t: any, sid: string) {
  return t.sessionExercises.filter((b: any) => b.sessionId === sid && b.deletedAt == null).sort((a: any, b: any) => a.orderIndex - b.orderIndex);
}
export function exById(t: any) { return new Map<string, any>(t.exercises.map((e: any) => [e.id, e])); }
export function historyOf(t: any) {
  const ex = exById(t);
  return t.sessions.filter((s: any) => s.deletedAt == null).map((s: any) => ({
    sessionId: s.id, startedAt: s.startedAt, endedAt: s.endedAt, pausedMs: s.pausedMs,
    exercises: blocksOf(t, s.id).map((b: any) => ({
      exerciseId: b.exerciseId, exerciseType: ex.get(b.exerciseId)?.exerciseType ?? "weight_reps",
      sets: setsOfBlock(t, b.id).map((x: any) => ({ setNo: x.setNo, side: x.side, setType: x.setType, weightKg: x.weightKg, reps: x.reps,
        durationSec: x.durationSec, distanceM: x.distanceM, rir: x.rir, rirMin: x.rirMin, rirMax: x.rirMax, rpe: x.rpe })),
    })),
  }));
}
export function muscleMap(t: any) { const m = new Map<string, any>(); for (const e of t.exercises) m.set(e.id, { targets: e.muscleTargets }); return m; }
export function withoutActive(t: any) {
  const dead = new Set(t.sessions.filter((s: any) => s.endedAt == null).map((s: any) => s.id));
  const seIds = new Set(t.sessionExercises.filter((b: any) => dead.has(b.sessionId)).map((b: any) => b.id));
  return { ...t, sessions: t.sessions.filter((s: any) => !dead.has(s.id)), sessionExercises: t.sessionExercises.filter((b: any) => !dead.has(b.sessionId)), setLogs: t.setLogs.filter((s: any) => !seIds.has(s.sessionExerciseId)) };
}
