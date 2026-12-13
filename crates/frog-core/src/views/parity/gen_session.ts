// Parity fixture for session views: runs the REAL TS helpers over demo.UTC.json rows.
// Ghost = convex sessions:lastSets semantics (latest prior block by createdAt/id, repo/convex.ts grouping + rirOf).
import { writeFileSync } from "node:fs";
import { computeRecords, countSets, groupSetsBySetNo, sessionVolumeKg, type RecordsSessionInput } from "@frog/core";
import { driftNudge, planFromSeed, planFromSnapshot } from "../../../../../apps/web/src/components/session/prescription";
import { resumeBlockIndex } from "../../../../../apps/web/src/components/session/entry";
import { plannedSetCount } from "../../../../../apps/web/src/components/session/log-nav";
import { buildDataset } from "./dataset";

const t = buildDataset();
const by = <T extends { id: string }>(xs: T[]) => new Map(xs.map((x) => [x.id, x]));
const sessions = by(t.sessions), blocks = by(t.sessionExercises), exs = by(t.exercises);
const setsOf = (bid: string) => t.setLogs.filter((s) => s.sessionExerciseId === bid).sort((a, b) => a.setNo - b.setNo || (a.side === "right" ? 1 : 0) - (b.side === "right" ? 1 : 0) || a.createdAt - b.createdAt);
const blocksOf = (sid: string) => t.sessionExercises.filter((b) => b.sessionId === sid).sort((a, b) => a.orderIndex - b.orderIndex);
const rirOf = (r: any) => r.rirMin ?? r.rir ?? r.rirMax ?? null;
const g1 = (r: any) => ({ weightKg: r.weightKg, reps: r.reps, durationSec: r.durationSec, distanceM: r.distanceM, rir: rirOf(r) });

function ghost(exId: string, excl: string, routineId?: string) {
  const c = t.sessionExercises.filter((b) => b.exerciseId === exId && b.id !== excl && (!routineId || sessions.get(b.sessionId)?.routineId === routineId))
    .sort((a, b) => b.createdAt - a.createdAt || (a.id < b.id ? 1 : -1));
  if (!c.length) return [];
  return groupSetsBySetNo(setsOf(c[0].id) as any[]).map(([l, r]: any[]) => ({ ...g1(l), otherSide: r ? g1(r) : null }));
}
function prior(exId: string, before: number, exclude: string): RecordsSessionInput[] {
  return t.sessionExercises.filter((b) => b.exerciseId === exId && b.sessionId !== exclude && sessions.get(b.sessionId)!.startedAt < before).map((b) => {
    const s = sessions.get(b.sessionId)!;
    return { sessionId: s.id, startedAt: s.startedAt, endedAt: s.endedAt, pausedMs: s.pausedMs, exercises: [{ exerciseId: exId, exerciseType: exs.get(exId).exerciseType, sets: setsOf(b.id) as any }] };
  });
}
function baseline(exId: string, before: number, exclude: string) {
  const r = computeRecords(prior(exId, before, exclude), { includeWarmups: false }).byExercise.get(exId);
  return { bestE1rmKg: r?.bests.best_e1rm?.value ?? null, bestWeightKg: r?.bests.heaviest_weight?.value ?? null,
    bestRepsAtWeight: r ? [...r.setRecords.entries()].map(([reps, x]: any) => ({ weightKg: x.weightKg, reps })) : [] };
}
const planOut = (p: any) => (p ? { repsMin: p.repsMin, repsMax: p.repsMax, rirMin: p.rirMin, rirMax: p.rirMax, sets: p.sets, loadKg: p.loadKg, firstSetMax: p.firstSetMax, isDeload: p.isDeload, ruleId: p.ruleId, source: p.source } : null);

const sorted = [...t.sessions].sort((a, b) => a.startedAt - b.startedAt);
const pick = sorted.filter((_, i) => i % 6 === 0 || i >= sorted.length - 3 || sorted[i].endedAt == null || sorted[i].routineId == null);
const out: any[] = [];
for (const s of pick) {
  const bl = blocksOf(s.id);
  const resume: { seId: string; committed: number; planned: number }[] = [];
  const blocksOut = bl.map((b) => {
    const sets = setsOf(b.id);
    const seeds = b.routineExerciseId ? t.routineSets.filter((r) => r.routineExerciseId === b.routineExerciseId).sort((a, c) => a.setNo - c.setNo) : [];
    const plan = planFromSnapshot(b as any) ?? planFromSeed(seeds.map((r) => ({ setType: r.setType, weightKg: r.targetWeightKg, reps: r.targetReps, repsMax: r.targetRepsMax, rirMin: r.targetRirMin, rirMax: r.targetRirMax })));
    const seedN = seeds.length ? seeds.length : (plan?.sets ?? 0);
    const of = plannedSetCount(seedN);
    const done = groupSetsBySetNo(sets as any[]).length;
    resume.push({ seId: b.id, committed: done, planned: of });
    const working = sets.filter((x) => x.setType !== "warmup").map((x) => ({ rir: rirOf(x), planned: { rirMin: x.plannedRirMin, rirMax: x.plannedRirMax } }));
    return { id: b.id, ghost: ghost(b.exerciseId, b.id), plan: planOut(plan), nudge: driftNudge(working), of, done, pr: baseline(b.exerciseId, s.startedAt, s.id) };
  });
  const vopts = { includeWarmups: false };
  const vb = bl.map((b) => ({ exerciseType: exs.get(b.exerciseId).exerciseType, sets: setsOf(b.id) as any }));
  const bw = [...t.measurements].sort((a, b) => (a.measuredOn < b.measuredOn ? 1 : -1)).find((m) => m.bodyweightKg != null)?.bodyweightKg ?? null;
  out.push({ input: { sessionId: s.id }, output: {
    blocks: blocksOut, resumeBlockIndex: resumeBlockIndex(resume, null),
    summary: { setCount: bl.reduce((n, b) => n + countSets(setsOf(b.id) as any, vopts), 0), volumeKg: sessionVolumeKg(vb as any, bw, vopts) },
  } });
}
writeFileSync("fixtures/session.json", JSON.stringify({ sessionViews: out }));
console.log("session cases", out.length);
