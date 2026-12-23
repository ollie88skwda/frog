import { writeFileSync } from "node:fs";
import { averageConfidence, bodyweightAverage7d, computeRecords, computeStreak, FIRST_WEEKDAY, volumeConfidence, weeklyBodyweightRatePct, WEEKLY_BAND } from "@frog/core";
import { bodyweightEntries, liftSeries, liftVerdict, lastRirs, muscleContributions, rirCoverage, scopeSessions, sessionCount, summarizeSessions, verdictWord, volumeRows, weeklyHardSets } from "../../../../../apps/web/src/components/progress/derive";
import { computeFindings } from "../../../../../apps/web/src/lib/findings";
import { history, muscleMap, tables } from "./ts_common";
import { NOW } from "./dataset";

const hist = history().sort((a: any, b: any) => a.startedAt - b.startedAt);
const muscles = muscleMap();
const rirMax = 4;
const now = NOW;
const mainIds: string[] = [];
{
  const counts = new Map<string, number>();
  for (const s of hist) for (const b of s.exercises) if (b.exerciseType === "weight_reps" && b.sets.some((x: any) => x.setType !== "warmup")) counts.set(b.exerciseId, (counts.get(b.exerciseId) ?? 0) + 1);
  mainIds.push(...[...counts.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id));
}
const lifts = mainIds.map((id) => {
  const s = liftSeries(hist, id); const v = liftVerdict(s);
  return { id, points: s.points.map((p) => [p.at, p.e1rm]), sessionsLogged: s.sessionsLogged, flagged: s.flaggedSets.length, noRir: s.noRirSets, lastRirs: lastRirs(hist, id),
    verdict: v.kind === "status" ? { kind: v.kind, state: v.status.state, n: v.status.n, deltaPct: v.status.deltaPct, rough: v.rough, scorePct: v.score?.pct ?? null, level: v.score?.level ?? null, claim: v.claim } : { kind: v.kind }, word: verdictWord(v) };
});
const win: any = {};
for (const w of ["7d", "prev7d", "4wk"] as const) { const r = volumeRows(hist, muscles, w, now, rirMax); win[w] = { hardSets: r.hardSets, noRirSets: r.noRirSets, unmapped: r.unmapped, rows: r.rows }; }
const topMuscles = win["4wk"].rows.slice(0, 4).map((r: any) => r.muscle);
const contrib: any = {}, weekly: any = {}, vconf: any = {};
for (const m of topMuscles) {
  contrib[m] = muscleContributions(hist, muscles, m, "4wk", now, rirMax);
  weekly[m] = weeklyHardSets(hist, muscles, m, now, rirMax);
  const c = volumeConfidence(weekly[m]); vconf[m] = c ? c.score.pct : null;
}
const scopes: any = {};
for (const sc of ["all", "90d", "30d", "last"] as const) scopes[sc] = rirCoverage(scopeSessions(hist, sc, now));
const bw = bodyweightEntries(tables.measurements);
const avg = bodyweightAverage7d(bw, now);
const overview = { sessions7: sessionCount(hist, now - 7 * 86400000, now + 1), sessionsPrev: sessionCount(hist, now - 14 * 86400000, now - 7 * 86400000), streak: computeStreak(hist.map((s: any) => s.startedAt), 0, now),
  bw: { kg: avg.kg, n: avg.n, rate: weeklyBodyweightRatePct(bw, now) } };
const rec = computeRecords(hist, { includeWarmups: false });
const records = { byExercise: [...rec.byExercise.entries()].map(([id, r]: any) => ({ id, bests: Object.fromEntries(Object.entries(r.bests).map(([k, v]: any) => [k, [v.value, v.sessionId, v.at]])) })), events: rec.events.map((e: any) => [e.exerciseId, e.prType, e.value, e.at, e.previous ?? null]) };
const fsess = hist.map((s: any) => ({ sessionId: s.sessionId, startedAt: s.startedAt, conditionValues: s.conditionValues, sets: s.exercises.flatMap((e: any) => e.sets.map((sl: any) => ({ exerciseId: e.exerciseId, exerciseName: e.exerciseName, weightKg: sl.weightKg, reps: sl.reps, setType: sl.setType, rir: sl.rir, rirMin: sl.rirMin, rirMax: sl.rirMax, rpe: sl.rpe }))) }));
const cf = computeFindings(fsess as any, tables.metrics);
const findings = { trends: cf.trends.map((t: any) => [t.exerciseId, t.verdict, t.pctChange, t.n, t.score?.pct ?? null]), countdowns: cf.countdowns.length, conditions: cf.conditions.map((c: any) => [c.conditionId, c.outcome.type, c.pctDiff, c.score.pct, c.n.high, c.n.low]), conditionCountdowns: cf.conditionCountdowns.length,
  recs: Object.fromEntries(Object.entries(cf.recommendations).map(([k, v]: any) => [k, v.map((r: any) => r.kind)])) };
const summaries = [...summarizeSessions(hist, rirMax).values()].map((s) => [s.sessionId, s.hardSets, s.rirAvg, s.headline?.e1rm ?? null, s.headline?.deltaPct ?? null]);
writeFileSync(new URL("./fixtures/progress.json", import.meta.url), JSON.stringify({ now, lifts, win, contrib, weekly, vconf, scopes, overview, records, findings, summaries, avgConf: averageConfidence([]) }));
console.log("progress", lifts.length, "lifts", findings.trends.length, "trends", findings.conditions.length, "conds", records.events.length, "events");
