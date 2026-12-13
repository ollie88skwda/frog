import { writeFileSync } from "node:fs";
import { computeStreak, evaluateCoach, lastPerformedByRoutine, localDateKey, muscleLabel, sevenDayMuscleSets, suggestRoutineId } from "@frog/core";
import { estimateMinutes, formatReps, formatRir, restartGapDays, routinePrescription } from "../../../../../apps/web/src/lib/coach-queries";
import { NOW } from "./dataset";
import { blocksOf, exById, historyOf, loadTables, muscleMap, setsOfBlock } from "./gen_common";

const tz = process.env.TZ ?? "UTC";
const t = loadTables(tz);
const ex = exById(t);
const SL = "00000000-0000-4000-8000-0000000000a1", ST = "00000000-0000-4000-8000-0000000000a5", CB = "00000000-0000-4000-8000-0000000000a3", CF = "00000000-0000-4000-8000-0000000000a4";
const isCompound = (e: any) => (e.mechanic ? e.mechanic === "compound" : (e.muscleTargets?.length ?? 0) >= 2);
const routines = [...t.routines].sort((a: any, b: any) => a.position - b.position || a.createdAt - b.createdAt);
const lp = lastPerformedByRoutine(t.sessions);
const prog = [...t.programs].filter((p: any) => p.active).sort((a: any, b: any) => b.createdAt - a.createdAt)[0];
const sid = suggestRoutineId(routines, lp, prog?.folderId);
const active = t.sessions.filter((s: any) => s.endedAt == null).sort((a: any, b: any) => b.createdAt - a.createdAt || b.startedAt - a.startedAt)[0];

function detailOf(rid: string) {
  return { exercises: t.routineExercises.filter((r: any) => r.routineId === rid).sort((a: any, b: any) => a.orderIndex - b.orderIndex).map((r: any) => ({
    ...r, exerciseName: ex.get(r.exerciseId).name, sets: t.routineSets.filter((s: any) => s.routineExerciseId === r.id).sort((a: any, b: any) => a.setNo - b.setNo) })) } as any;
}
const num = (m: any, k: string) => (m && typeof m[k] === "number" ? m[k] : null);
function coachInput(rid: string) {
  const d = detailOf(rid);
  const plan = d.exercises.flatMap((re: any) => {
    const sets = re.sets.filter((s: any) => s.setType !== "warmup"); const f = sets[0];
    if (!f || f.targetReps == null) return []; const rirMin = f.targetRirMin ?? f.targetRirMax; if (rirMin == null) return [];
    return [{ exerciseId: re.exerciseId, dayKey: rid, planned: { repsMin: f.targetReps, repsMax: f.targetRepsMax ?? f.targetReps, rirMin, rirMax: f.targetRirMax ?? rirMin, sets: sets.length, loadKg: f.targetWeightKg, isDeload: undefined, firstSetMax: undefined, prescriptionRuleId: undefined } }];
  });
  return {
    asOf: NOW,
    sessions: t.sessions.map((s: any) => ({ id: s.id, startedAt: s.startedAt, endedAt: s.endedAt, sleepH: num(s.conditionValues, SL), stress: num(s.conditionValues, ST), carbsG: num(s.conditionValues, CB), caffeineMg: num(s.conditionValues, CF),
      exercises: blocksOf(t, s.id).map((b: any) => ({ exerciseId: b.exerciseId,
        planned: b.plannedRepsMin != null && b.plannedRirMin != null && b.plannedSets != null ? { repsMin: b.plannedRepsMin, repsMax: b.plannedRepsMax ?? b.plannedRepsMin, rirMin: b.plannedRirMin, rirMax: b.plannedRirMax ?? b.plannedRirMin, sets: b.plannedSets, loadKg: b.plannedLoadKg, isDeload: b.plannedIsDeload ?? undefined, firstSetMax: b.plannedFirstSetMax ?? undefined, prescriptionRuleId: b.prescriptionRuleId } : null,
        sets: setsOfBlock(t, b.id).map((x: any) => ({ setNo: x.setNo, side: x.side, setType: x.setType, weightKg: x.weightKg, reps: x.reps, rirMin: x.rirMin ?? x.rir, rirMax: x.rirMax ?? x.rir, completed: x.completed })) })) })),
    currentSessionId: t.sessions.filter((s: any) => s.endedAt == null).sort((a: any, b: any) => b.startedAt - a.startedAt)[0]?.id,
    exercises: new Map(t.exercises.map((e: any) => [e.id, { id: e.id, name: e.name, equipment: e.equipment, isCompound: isCompound(e), muscleTargets: e.muscleTargets ?? [] }])),
    plan,
    prefs: { dismissed: t.coachEvents.filter((e: any) => e.state === "dismissed").map((e: any) => ({ suggestionId: e.suggestionId, ruleId: e.ruleId, exerciseId: e.exerciseId, scope: e.scope ?? "once", at: e.createdAt })), rulesOff: [], tzOffsetMin: 0, enabled: true },
    bodyweight: t.measurements.filter((m: any) => m.bodyweightKg != null).map((m: any) => ({ measuredOn: m.measuredOn, kg: m.bodyweightKg })),
  } as any;
}
const out: any = { tz, date: localDateKey(NOW), now: NOW, suggestedRoutineId: sid, activeSessionId: active?.id ?? null, sessionCount: t.sessions.length };
out.routines = routines.map((r: any) => ({ id: r.id, lastPerformedAt: lp.get(r.id) ?? null, exerciseCount: t.routineExercises.filter((x: any) => x.routineId === r.id).length }));
out.streakWeeks = computeStreak(t.sessions.map((s: any) => s.startedAt), 0, NOW).weeks;
const hist = historyOf(t);
const sd = sevenDayMuscleSets(hist, muscleMap(t), { now: NOW, includeWarmups: false, firstWeekday: 0 });
out.weekMuscles = Object.entries(sd).filter(([, n]) => (n as number) > 0).sort((a, b) => (b[1] as number) - (a[1] as number)).slice(0, 6).map(([m, n]) => ({ muscle: m, label: muscleLabel(m), sets: n }));
out.lastSessionId = [...t.sessions].filter((s: any) => s.endedAt != null).sort((a: any, b: any) => b.startedAt - a.startedAt || (a.id < b.id ? 1 : -1))[0]?.id;
const rid = sid!;
const d = detailOf(rid);
const pres = d.exercises.map(routinePrescription);
out.authoredRows = pres.map((p: any) => ({ exerciseId: p.exerciseId, sets: p.sets, reps: formatReps(p), rir: formatRir(p), loadKg: p.loadKg }));
out.estMinutes = estimateMinutes(d);
const lastEnded = Math.max(...t.sessions.filter((s: any) => s.endedAt != null).map((s: any) => s.endedAt));
out.restartGapDays = restartGapDays(lastEnded, NOW);
if (tz === "UTC") {
  const r = evaluateCoach(coachInput(rid));
  out.coach = { cards: [...(r.banner ? [r.banner] : []), ...r.suggestions.filter((s) => s.surfaces.some((x) => x === "prescription" || x === "weekly") && s.id !== r.banner?.id)].map((s) => ({ id: s.id, ruleId: s.ruleId, message: s.message, exerciseId: s.exerciseId })),
    prescriptions: [...r.perExercise.entries()].filter(([, s]) => s.prescription).map(([id, s]) => ({ exerciseId: id, p: s.prescription })) };
}
writeFileSync(new URL(`./fixtures/today.${tz.replace("/", "_")}.json`, import.meta.url), JSON.stringify(out));
console.log("today", tz, sid, out.authoredRows.length, out.coach?.cards.length, out.coach?.prescriptions.length, out.estMinutes, out.streakWeeks);
