import { measurementsCsv, setsCsv } from "../../../../packages/core/src/export/csv";
import type { Rng } from "../rng";
const WORDS = ["Bench, Press", 'He said "hi"', "plain", "multi\nline", "", "Squat", "é", "a,b\nc\"d"];
// exportAll's pure assembly (convex.ts:855-900): byCreated sort per table, schemaVersion 3, JSON.stringify(bundle, null, 2).
const byCreated = (a: any, b: any) => (a.createdAt as number) - (b.createdAt as number) || String(a.id).localeCompare(String(b.id));
const TABLES = ["exercises", "machines", "metrics", "sessions", "sessionExercises", "setLogs", "measurements", "routineFolders", "routines", "routineExercises", "routineSets"];
function assemble(t: Record<string, any[]>, exportedAt: number) {
  const o: any = { schemaVersion: 3, exportedAt };
  for (const k of TABLES) o[k] = [...(t[k] ?? [])].sort(byCreated);
  return o;
}
export default (r: Rng) => {
  const f: Record<string, { input: unknown; output: unknown }[]> = { setsCsv: [], measurementsCsv: [], exportJson: [] };
  const cell = (xs: any[]) => r.pick(xs);
  for (let i = 0; i < 120; i++) {
    const nEx = r.int(0, 4), nM = r.int(0, 3), nS = r.int(0, 3);
    const exercises = Array.from({ length: nEx }, (_, k) => ({ id: `e${k}`, name: r.pick(WORDS), createdAt: r.int(0, 3), ownerId: null }));
    const metrics = Array.from({ length: nM }, (_, k) => ({ id: `m${k}`, name: r.pick(WORDS), scope: r.pick(["session", "set", "session"]), createdAt: r.int(0, 3) }));
    const sessions = Array.from({ length: nS }, (_, k) => ({ id: `s${k}`, title: cell([null, "T", "A,B"]), startedAt: r.pick([0, 1_767_348_000_000, 1_783_944_000_123, r.int(0, 2e12), -86_400_000]), conditionValues: r.pick([null, {}, Object.fromEntries(metrics.map((m) => [m.id, r.pick([7.5, "x,y", 0, null, true])]))]), createdAt: r.int(0, 3) }));
    const sessionExercises = sessions.flatMap((s, k) => [{ id: `se${k}`, sessionId: s.id, exerciseId: r.pick(["e0", "e1", "zz"]), createdAt: 1 }]);
    const setLogs = Array.from({ length: r.int(0, 8) }, (_, k) => ({ id: `l${k}`, sessionExerciseId: r.pick(["se0", "se1", "se9"]), setNo: r.int(0, 4), side: r.pick([null, "left"]), setType: r.pick(["normal", "warmup"]), weightKg: r.pick([null, 0, 60, 62.5, 100.25]), reps: r.pick([null, 5, 8]), durationSec: r.pick([null, 30]), distanceM: r.pick([null, 400.5]), rir: r.pick([null, 2]), rirMin: null, rirMax: null, rpe: r.pick([null, 8.5]), restSec: r.pick([null, 90]), note: cell([null, "n", "He said \"x\"", "a,b", "l1\nl2"]), deletedAt: r.pick([null, null, null, 5]), createdAt: r.int(0, 3) }));
    const bundle = { schemaVersion: 3, exportedAt: 1, exercises, machines: [], metrics, sessions, sessionExercises, setLogs };
    f.setsCsv.push({ input: bundle, output: setsCsv(bundle as any) });
    const ms = Array.from({ length: r.int(0, 5) }, (_, k) => ({ id: `ms${k}`, measuredOn: r.pick(["2026-01-02", "2025-12-31", "2026-01-10", "2026-01-2"]), bodyweightKg: r.pick([null, 82.5, 80]), bodyfatPct: r.pick([null, 15.2]), neckCm: r.pick([null, 40]), waistCm: r.pick([null, 90.5]), bicepLCm: r.pick([null, 35]), calfRCm: r.pick([null, 38.1]), deletedAt: r.pick([null, null, 3]) }));
    f.measurementsCsv.push({ input: ms, output: measurementsCsv(ms as any) });
    // JSON export
    const tabs: Record<string, any[]> = {};
    for (const k of TABLES) tabs[k] = Array.from({ length: r.int(0, 4) }, (_, j) => ({ id: r.pick(["a", "B", "c1", "C1", "é", `x${j}`]), createdAt: r.int(0, 2), ownerId: r.pick([null, "u1"]), name: r.pick(WORDS), n: r.pick([1, 2.5, null, 0.1]), nested: r.pick([null, { a: [1, 2], b: {} }]) }));
    const at = r.int(0, 2e12);
    f.exportJson.push({ input: [tabs, at], output: JSON.stringify(assemble(tabs, at), null, 2) });
  }
  return f;
};
