// Deterministic demo-shaped dataset (scripts/seed-dev-account.ts shape: 24 weeks x 4 routines, ~85 sessions)
// as camelCase tables the Rust MemSource loads. No Convex. Run under TZ=<zone> (default UTC).
import { readFileSync } from "node:fs";
import { SEED_CONDITIONS as C } from "@frog/core";

export const NOW = Date.UTC(2026, 11, 13, 15, 0, 0); // Sunday 2026-12-13 15:00 UTC
const DAY = 86_400_000;
const WEEKS = 24;
let _s = 0x9e3779b9;
function rnd(): number {
  _s |= 0; _s = (_s + 0x6d2b79f5) | 0;
  let t = Math.imul(_s ^ (_s >>> 15), 1 | _s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
let _u = 0;
const uuid = () => `00000000-0000-4000-9000-${String(++_u).padStart(12, "0")}`;
const jitter = (sp: number) => (rnd() - 0.5) * 2 * sp;
const pick = <T,>(xs: T[]): T => xs[Math.floor(rnd() * xs.length)];
const round = (v: number, step: number) => Math.round(v / step) * step;

type Slot = { name: string; sets: number; reps: number; repsMax?: number; kg: number; gain: number; warmups?: number; rest: number };
const ROUTINES: { name: string; slots: Slot[] }[] = [
  { name: "Upper A — Press", slots: [
    { name: "Bench Press", sets: 4, reps: 5, kg: 82.5, gain: 0.9, warmups: 2, rest: 180 },
    { name: "Overhead Press", sets: 3, reps: 8, kg: 47.5, gain: -0.05, rest: 150 },
    { name: "Bent Over Barbell Row", sets: 4, reps: 8, kg: 70, gain: 0.7, rest: 150 },
    { name: "Triceps Pushdown", sets: 3, reps: 12, repsMax: 15, kg: 32.5, gain: 0.35, rest: 90 },
    { name: "Face Pull", sets: 3, reps: 15, kg: 22.5, gain: 0.2, rest: 60 } ] },
  { name: "Lower A — Squat", slots: [
    { name: "Barbell Squat", sets: 4, reps: 5, kg: 105, gain: 1.2, warmups: 2, rest: 210 },
    { name: "Romanian Deadlift", sets: 3, reps: 8, kg: 90, gain: 0.9, rest: 180 },
    { name: "Leg Press", sets: 3, reps: 12, kg: 160, gain: 2.5, rest: 120 },
    { name: "Lying Leg Curls", sets: 3, reps: 12, repsMax: 15, kg: 45, gain: 0.5, rest: 90 },
    { name: "Hanging Leg Raise", sets: 3, reps: 12, kg: 0, gain: 0, rest: 60 } ] },
  { name: "Upper B — Pull", slots: [
    { name: "Pullups", sets: 4, reps: 8, kg: 0, gain: 0, rest: 150 },
    { name: "Incline Dumbbell Press", sets: 4, reps: 8, repsMax: 10, kg: 30, gain: 0.35, rest: 150 },
    { name: "Seated Cable Rows", sets: 3, reps: 10, kg: 65, gain: 0.6, rest: 120 },
    { name: "Lat Pulldown", sets: 3, reps: 12, kg: 60, gain: 0.6, rest: 90 },
    { name: "Barbell Curl", sets: 3, reps: 10, repsMax: 12, kg: 34, gain: -0.18, rest: 75 } ] },
  { name: "Lower B — Deadlift", slots: [
    { name: "Barbell Deadlift", sets: 3, reps: 3, kg: 140, gain: 1.5, warmups: 2, rest: 240 },
    { name: "Dumbbell Lunges", sets: 3, reps: 10, kg: 22.5, gain: 0.3, rest: 120 },
    { name: "Leg Extensions", sets: 3, reps: 15, kg: 50, gain: 0.6, rest: 90 },
    { name: "Standing Military Press", sets: 3, reps: 8, kg: 42.5, gain: 0.4, rest: 120 },
    { name: "Plank", sets: 3, reps: 1, kg: 0, gain: 0, rest: 60 } ] },
];
const DAY_PLAN: Record<number, number> = { 1: 0, 2: 1, 4: 2, 5: 3 };
const SKIPPED_WEEKS = new Set([6, 17]);
const DELOAD_WEEKS = new Set([4, 12, 20]);
const MISSED_FRIDAY_WEEKS = new Set([3, 9, 14, 22]);
const LEVELS = {
  sleep: { lo: [5.6, 6.2, 5.9, 6.4], hi: [7.6, 8.2, 7.4, 8.5] },
  stress: { lo: [2, 3, 3, 4], hi: [6, 7, 8, 7] },
  carbs: { lo: [15, 30, 20, 35], hi: [90, 115, 100, 130] },
  caffeine: { lo: [0, 0, 100, 100], hi: [200, 300, 200, 300] },
};

function at(daysAgo: number, hour: number, min: number): number {
  const d = new Date(NOW); d.setHours(hour, min, 0, 0);
  return d.getTime() - daysAgo * DAY;
}
function daysAgoFor(week: number, dow: number): number {
  const today = new Date(NOW); today.setHours(0, 0, 0, 0);
  const sunday = today.getTime() - today.getDay() * DAY;
  const target = sunday - (week - 1) * 7 * DAY + dow * DAY;
  return Math.round((today.getTime() - target) / DAY);
}
function dateKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export type Tables = Record<string, any[]>;

export function buildDataset(): Tables {
  _s = 0x9e3779b9; _u = 0;
  const seed = JSON.parse(readFileSync(new URL("../../../../../scripts/convex/global-seed.json", import.meta.url), "utf8"));
  const exByName = new Map<string, any>(seed.exercises.map((e: any) => [e.name, e]));
  const wanted = [...new Set(ROUTINES.flatMap((r) => r.slots.map((s) => s.name)))];
  const used = new Map<string, any>();
  for (const n of wanted) { const e = exByName.get(n); if (!e) throw new Error(`missing ${n}`); used.set(n, e); }
  // extra: a few library rows used by the extras (unilateral / duration / distance)
  const t: Tables = {
    exercises: [], machines: [], metrics: seed.metrics, trackedConditions: [], exerciseFavorites: [], exercisePrefs: [],
    routineFolders: [], routines: [], routineExercises: [], routineSets: [], programs: [], sessions: [], sessionExercises: [],
    setLogs: [], measurements: [], userPrefs: [], coachEvents: [], sessionMedia: [],
  };
  const stampT = (x: number) => ({ createdAt: x, updatedAt: x, deletedAt: null });
  const base = NOW - WEEKS * 7 * DAY;
  // library exercises (global rows, ownerId null) + one custom
  for (const e of used.values()) t.exercises.push({ ...e, isCompound: null });
  const dbRow = exByName.get("Dumbbell Lunges"); if (dbRow) dbRow.laterality = "unilateral";
  const custom = { ...used.get("Plank"), id: uuid(), name: "Weighted Sled Drag", isCustom: true, ownerId: "dev", createdBy: "dev", exerciseType: "distance_duration", muscleTargets: [{ muscle: "quads", role: "primary", tier: null }, { muscle: "glutes", role: "secondary", tier: null }], equipment: "sled", ...stampT(base) };
  t.exercises.push(custom);
  const unil = { ...used.get("Dumbbell Lunges"), id: used.get("Dumbbell Lunges").id, laterality: "unilateral" };
  t.exercises = t.exercises.map((e) => (e.id === unil.id ? unil : e));
  const machine = { id: uuid(), ...stampT(base), name: "Hammer Strength Row", brand: "Hammer Strength", catalogKey: null, settings: [{ label: "Seat", value: 4, photoPath: null }], notes: null, photoPath: null };
  t.machines.push(machine);
  const rowEx = t.exercises.find((e) => e.name === "Seated Cable Rows"); if (rowEx) rowEx.machineId = machine.id;
  const typeOf = new Map(t.exercises.map((e) => [e.name, e.exerciseType as string]));
  const hasWeight = (n: string) => ["weight_reps", "weighted_bodyweight"].includes(typeOf.get(n)!);
  const idOf = (n: string) => t.exercises.find((e) => e.name === n)!.id as string;

  const folderId = uuid();
  t.routineFolders.push({ id: folderId, ...stampT(base), name: "Upper / Lower 4×", position: 0 });
  t.programs.push({ id: uuid(), ...stampT(base), source: "library", libraryKey: "upper-lower-4x", config: { daysPerWeek: 4, goal: "hypertrophy", experience: "intermediate" }, folderId, active: true });
  const routineId: string[] = []; const rexIds: string[][] = [];
  ROUTINES.forEach((r, i) => {
    const id = uuid(); routineId.push(id); rexIds.push([]);
    t.routines.push({ id, ...stampT(base), name: r.name, folderId, position: i, description: null });
    r.slots.forEach((s, j) => {
      const reId = uuid(); rexIds[i].push(reId);
      t.routineExercises.push({ id: reId, ...stampT(base), routineId: id, exerciseId: idOf(s.name), orderIndex: j, restSec: s.rest, note: null, supersetGroup: null, repClass: null });
      for (let n = 0; n < s.sets; n++)
        t.routineSets.push({ id: uuid(), ...stampT(base), routineExerciseId: reId, setNo: n, setType: "normal",
          targetWeightKg: hasWeight(s.name) ? round(s.kg + s.gain * WEEKS * 0.6, 2.5) : null, targetReps: s.reps, targetRepsMax: s.repsMax ?? null,
          targetDurationSec: null, targetDistanceM: null, targetRirMin: n === 0 ? 1 : null, targetRirMax: n === 0 ? 3 : null, laterality: null });
    });
  });

  type Planned = { week: number; weekIdx: number; rIdx: number; daysAgo: number; deload: boolean };
  const planned: Planned[] = [];
  for (let week = WEEKS; week >= 1; week--) {
    if (SKIPPED_WEEKS.has(week)) continue;
    for (const [dowStr, rIdx] of Object.entries(DAY_PLAN)) {
      const dow = Number(dowStr); const daysAgo = daysAgoFor(week, dow);
      if (daysAgo < 0) continue;
      if (dow === 5 && MISSED_FRIDAY_WEEKS.has(week)) continue;
      planned.push({ week, weekIdx: WEEKS - week, rIdx, daysAgo, deload: DELOAD_WEEKS.has(week) });
    }
  }
  const bits = new Map<Planned, [number, number, number]>();
  for (const p of planned) bits.set(p, [0, 0, 0]);
  for (const rIdx of [0, 1, 2, 3]) {
    const own = planned.filter((p) => p.rIdx === rIdx);
    const stratify = (list: Planned[], depth: number) => {
      if (depth > 2) return;
      const a: Planned[] = [], b: Planned[] = [];
      list.forEach((p, i) => (i % 2 === 0 ? a : b).push(p));
      for (const p of b) bits.get(p)![depth] = 1;
      stratify(a, depth + 1); stratify(b, depth + 1);
    };
    stratify(own, 0);
  }
  const seen: Record<number, number> = {};
  for (const plan of planned) {
    const { weekIdx, rIdx, daysAgo, deload } = plan;
    const startedAt = at(daysAgo, 17 + Math.floor(rnd() * 2), Math.floor(rnd() * 55));
    if (startedAt > NOW) continue;
    const [b0, b1, b2] = bits.get(plan)!;
    seen[rIdx] = (seen[rIdx] ?? 0) + 1; const rep = seen[rIdx] % 4;
    const lvl = (m: { lo: number[]; hi: number[] }, hi: number) => (hi ? m.hi : m.lo)[rep];
    const sleepH = Math.round((lvl(LEVELS.sleep, b0) + jitter(0.2)) * 10) / 10;
    const stress = lvl(LEVELS.stress, b0 ^ b1);
    const carbs = Math.max(0, Math.round((lvl(LEVELS.carbs, b1) + jitter(6)) / 5) * 5);
    const caffeine = lvl(LEVELS.caffeine, b2);
    const form = 1 + ((sleepH - 7) / 1.6) * 0.045 - ((stress - 5) / 5) * 0.025 + jitter(0.01);
    const sessionId = uuid();
    const durationMin = 52 + Math.round(jitter(14)) + (deload ? -10 : 0);
    t.sessions.push({ id: sessionId, ...stampT(startedAt), title: ROUTINES[rIdx].name, startedAt, endedAt: startedAt + durationMin * 60_000, routineId: routineId[rIdx],
      pausedMs: rnd() < 0.2 ? Math.round(rnd() * 240_000) : 0,
      conditionValues: { [C.sleepH]: sleepH, [C.stress]: stress, [C.preCarbsG]: carbs, [C.caffeineMg]: caffeine, ...(rnd() < 0.25 ? { [C.mealNote]: pick(["oats + banana", "rice + chicken", "protein shake only", "big lunch, felt heavy"]) } : {}) },
      notes: rnd() < 0.18 ? pick(["Bar speed felt good.", "Left shoulder cranky on the last set.", "Gym was packed, rushed the accessories.", "Deload — kept everything crisp."]) : null, shareSlug: null });
    ROUTINES[rIdx].slots.forEach((s, j) => {
      const seId = uuid();
      const wk = hasWeight(s.name);
      const firstWorking = wk ? round((s.kg + s.gain * weekIdx) * form * (deload ? 0.9 : 1), 2.5) : 0;
      t.sessionExercises.push({ id: seId, ...stampT(startedAt), sessionId, exerciseId: idOf(s.name), orderIndex: j, restSec: s.rest,
        note: j === 0 && rnd() < 0.15 ? "Pause on the chest, no bounce." : null, supersetGroup: null, routineExerciseId: rexIds[rIdx][j],
        plannedRepsMin: s.reps, plannedRepsMax: s.repsMax ?? s.reps, plannedRirMin: 1, plannedRirMax: 3, plannedSets: s.sets,
        plannedLoadKg: wk ? round(s.kg + s.gain * WEEKS * 0.6, 2.5) : null, plannedFirstSetMax: null, plannedIsDeload: deload, prescriptionRuleId: null, snapshotSource: "start" });
      let setNo = 0;
      const unilateral = s.name === "Dumbbell Lunges";
      const push = (o: any) => t.setLogs.push({ id: uuid(), ...stampT(startedAt), sessionExerciseId: seId, setType: "normal", weightKg: null, reps: null, durationSec: null, distanceM: null,
        rir: null, rirMin: null, rirMax: null, rpe: null, note: null, restSec: s.rest, metricValues: null, completed: true, side: null, plannedRirMin: null, plannedRirMax: null, ...o });
      for (let w = 0; w < (s.warmups ?? 0); w++) { push({ setNo: setNo++, setType: "warmup", weightKg: wk ? round(firstWorking * (0.5 + 0.15 * w), 2.5) : null, reps: 5, restSec: 60 }); }
      for (let n = 0; n < s.sets; n++) {
        const reps = Math.max(1, s.reps - (n >= 2 ? 1 : 0) + (rnd() < 0.25 ? 1 : 0));
        const rir = deload ? 3 + (n === 0 ? 1 : 0) : Math.max(0, 3 - n - (rnd() < 0.3 ? 1 : 0));
        const kind = rir === 0 && n === s.sets - 1 && rnd() < 0.25 ? "failure" : "normal";
        const w = !wk ? null : n === 0 ? firstWorking : round(firstWorking * (1 - 0.02 * n), 2.5);
        if (unilateral) { for (const side of ["left", "right"]) push({ setNo, setType: kind, weightKg: w, reps: side === "right" ? Math.max(1, reps - 1) : reps, rir, side, plannedRirMin: 1, plannedRirMax: 3 }); setNo++; }
        else push({ setNo: setNo++, setType: kind, weightKg: w, reps, rir, plannedRirMin: n === 0 ? 1 : null, plannedRirMax: n === 0 ? 3 : null });
      }
    });
  }

  // Extra finished session: custom distance_duration + rirMin/rirMax range + rpe-only set (edge shapes).
  {
    const startedAt = at(40, 9, 0) + 7 * 60_000; const sid = uuid(); const seA = uuid(), seB = uuid();
    t.sessions.push({ id: sid, ...stampT(startedAt), title: null, startedAt, endedAt: startedAt + 40 * 60_000, routineId: null, pausedMs: 0, conditionValues: null, notes: null, shareSlug: null });
    const mk = (id: string, ex: string, ord: number) => t.sessionExercises.push({ id, ...stampT(startedAt), sessionId: sid, exerciseId: idOf(ex), orderIndex: ord, restSec: null, note: null, supersetGroup: null, routineExerciseId: null, plannedRepsMin: null, plannedRepsMax: null, plannedRirMin: null, plannedRirMax: null, plannedSets: null, plannedLoadKg: null, plannedFirstSetMax: null, plannedIsDeload: null, prescriptionRuleId: null, snapshotSource: null });
    mk(seA, "Weighted Sled Drag", 0); mk(seB, "Bench Press", 1);
    const ps = (se: string, o: any) => t.setLogs.push({ id: uuid(), ...stampT(startedAt), sessionExerciseId: se, setType: "normal", weightKg: null, reps: null, durationSec: null, distanceM: null, rir: null, rirMin: null, rirMax: null, rpe: null, note: null, restSec: null, metricValues: null, completed: true, side: null, plannedRirMin: null, plannedRirMax: null, ...o });
    ps(seA, { setNo: 0, distanceM: 40, durationSec: 30 }); ps(seA, { setNo: 1, distanceM: 40, durationSec: 28 });
    ps(seB, { setNo: 0, weightKg: 90, reps: 5, rirMin: 1, rirMax: 2 }); ps(seB, { setNo: 1, weightKg: 90, reps: 4, rpe: 9 }); ps(seB, { setNo: 2, weightKg: 85, reps: 8 });
  }
  // Active (unfinished) session today, from routine 0, partially logged; plus last-session carry-forward notes.
  {
    const startedAt = NOW - 25 * 60_000; const sid = uuid();
    t.sessions.push({ id: sid, ...stampT(startedAt), title: ROUTINES[0].name, startedAt, endedAt: null, routineId: routineId[0], pausedMs: 60_000, conditionValues: { [C.sleepH]: 7.5 }, notes: null, shareSlug: null });
    ROUTINES[0].slots.forEach((s, j) => {
      const seId = uuid();
      t.sessionExercises.push({ id: seId, ...stampT(startedAt), sessionId: sid, exerciseId: idOf(s.name), orderIndex: j, restSec: s.rest, note: j === 1 ? "elbows tucked" : null, supersetGroup: null, routineExerciseId: rexIds[0][j],
        plannedRepsMin: s.reps, plannedRepsMax: s.repsMax ?? s.reps, plannedRirMin: 1, plannedRirMax: 3, plannedSets: s.sets, plannedLoadKg: hasWeight(s.name) ? round(s.kg + s.gain * WEEKS * 0.7, 2.5) + 2.5 : null, plannedFirstSetMax: null, plannedIsDeload: false, prescriptionRuleId: "C2c-progress", snapshotSource: "start" });
      const done = j === 0 ? 3 : j === 1 ? 1 : 0;
      for (let n = 0; n < done; n++)
        t.setLogs.push({ id: uuid(), ...stampT(startedAt + (j * 5 + n) * 60_000), sessionExerciseId: seId, setNo: n, setType: "normal", weightKg: hasWeight(s.name) ? round(s.kg + s.gain * WEEKS * 0.7, 2.5) + 2.5 : null, reps: s.reps + (n === 2 ? 2 : 0), durationSec: null, distanceM: null,
          rir: n === 0 ? 3 : n === 1 ? 4 : 5, rirMin: null, rirMax: null, rpe: null, note: null, restSec: s.rest, metricValues: null, completed: true, side: null, plannedRirMin: 1, plannedRirMax: 3 });
    });
  }
  // measurements
  for (let week = WEEKS; week >= 1; week--) {
    const weekIdx = WEEKS - week; const d = daysAgoFor(week, 0); if (d < 0) continue;
    const when = at(d, 8, 0);
    t.measurements.push({ id: uuid(), ...stampT(when), measuredOn: dateKey(when), photoPath: null,
      bodyweightKg: Math.round((79.5 + Math.sin(weekIdx / 3.5) * 0.8 + jitter(0.3)) * 10) / 10, bodyfatPct: Math.round((15.5 - weekIdx * 0.05 + jitter(0.4)) * 10) / 10,
      waistCm: Math.round((83 - weekIdx * 0.05 + jitter(0.5)) * 10) / 10, chestCm: Math.round((104 + weekIdx * 0.06 + jitter(0.4)) * 10) / 10,
      bicepLCm: Math.round((37.5 + weekIdx * 0.03 + jitter(0.3)) * 10) / 10, bicepRCm: Math.round((37.8 + weekIdx * 0.03 + jitter(0.3)) * 10) / 10,
      thighLCm: Math.round((60 + weekIdx * 0.04 + jitter(0.4)) * 10) / 10, thighRCm: Math.round((60.2 + weekIdx * 0.04 + jitter(0.4)) * 10) / 10 });
  }
  [C.sleepH, C.stress, C.preCarbsG, C.caffeineMg].forEach((metricId, i) => t.trackedConditions.push({ id: uuid(), ...stampT(NOW), metricId, tracked: true, position: i }));
  ["Bench Press", "Barbell Squat", "Barbell Deadlift", "Pullups"].forEach((n) => t.exerciseFavorites.push({ id: uuid(), ...stampT(NOW), exerciseId: idOf(n), favorite: true }));
  t.exercisePrefs.push({ id: uuid(), ...stampT(NOW), exerciseId: idOf("Lat Pulldown"), weightUnit: "lb", generatorExcluded: false });
  t.userPrefs.push({ id: uuid(), ...stampT(NOW), includeWarmupsInStats: false, defaultRestSec: 150, previousValuesScope: "any", bodyDiagram: "neutral", displayName: "Frog Dev", weightUnit: "kg" });
  t.coachEvents.push({ id: uuid(), ...stampT(NOW - 3 * DAY), suggestionId: "s1", ruleId: "C2c-progress", exerciseId: idOf("Bench Press"), sessionId: null, state: "dismissed", scope: "once", payload: null });
  return t;
}
