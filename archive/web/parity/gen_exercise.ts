import { writeFileSync } from "node:fs";
import { computeRecords, formatPrValue } from "@frog/core";
import { filterExercises } from "../../../../../apps/web/src/components/exercise-filter";
import { liftSeries } from "../../../../../apps/web/src/components/progress/derive";
import { history, tables } from "./ts_common";
import { NOW } from "./dataset";
const hist = history().sort((a: any, b: any) => a.startedAt - b.startedAt);
const cases = [["", "", "", ""], ["bench", "", "", ""], ["chest", "", "", ""], ["", "quads", "", ""], ["", "", "S", ""], ["", "", "unrated", ""], ["", "", "", "barbell"], ["curl", "biceps", "", "barbell"], ["lats", "", "", ""]];
const list = cases.map(([q, m, t, eq]) => ({ q, m, t, eq, ids: filterExercises(tables.exercises, q, m, t as any, eq).map((e: any) => e.id) }));
// recent ids: sessions:recentExerciseIds (set createdAt desc, 30 days)
const since = NOW - 30 * 86400000; const blockEx = new Map(tables.sessionExercises.map((b: any) => [b.id, b.exerciseId]));
const seen = new Set<string>(); const recent: string[] = [];
for (const s of [...tables.setLogs].sort((a: any, b: any) => b.createdAt - a.createdAt)) { if (s.createdAt < since) continue; const ex = blockEx.get(s.sessionExerciseId) as string; if (!ex || seen.has(ex)) continue; seen.add(ex); recent.push(ex); }
const rec = computeRecords(hist, { includeWarmups: false });
const detail = tables.exercises.map((e: any) => {
  const ls = liftSeries(hist, e.id); const r = rec.byExercise.get(e.id);
  return { id: e.id, e1rm: ls.points.map((p: any) => [p.at, p.e1rm]), records: r ? Object.entries(r.bests).map(([k, v]: any) => [k, v.at, formatPrValue(k, v.value, "kg", "km")]) : [], sessions: hist.filter((s: any) => s.exercises.some((b: any) => b.exerciseId === e.id && b.sets.length)).length };
});
writeFileSync(new URL("./fixtures/exercise.json", import.meta.url), JSON.stringify({ now: NOW, list, recent, detail }));
console.log("exercise", list.length, recent.length);
