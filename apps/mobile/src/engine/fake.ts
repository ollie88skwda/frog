/**
 * Fixture-backed fake engine with the same `Engine` interface as the Rust bridge (WP5 swaps it in).
 * In-memory, deterministic, mutable (logging a set really changes the next reads and fires onChange).
 * Realistic data: 1 user, 3 routines, 14 sessions over ~7 weeks (push/pull/legs), measurements, one
 * open session. Not a spec for numeric parity; domain math lives in frog-domain.
 */
import type {
  ArgsOf, BootArgs, BootInfo, ChangeEvent, ConditionDef, Engine, EngineError, EngineErrorCode, Exercise,
  ExerciseLite, GhostSet, HistoryRow, Id, LoggedSet, Machine, Measurement, Metric, MethodName, Ms, Prefill,
  PrHit, ResultOf, Routine, RoutineExercise, RoutineSet, Session, SessionBlockView, SessionExercise, SetLog,
  SyncStatus, TodayView, UserPrefs, Units, SessionView, HistoryDetailView, ProgressView, SeriesPoint,
  PostSaveSummary, SetType, CalendarMonth, ExerciseDetailView, RoutineDetail, Json, RoutineFolder, Program,
} from "./types";
import { ASYNC_METHODS } from "./types";

const DAY = 86_400_000;
const NOW_FIXED = Date.UTC(2026, 11, 13, 10, 0, 0); // 2026-12-13 10:00Z
const USER = "user_fake_demo";
let idn = 0;
const nid = (p = "id") => `${p}-0000-4000-8000-${String(++idn).padStart(12, "0")}`;
const e1rm = (w: number, r: number) => w * (1 + r / 30);

function fail(code: EngineErrorCode, op: string, message: string, kind: EngineError["kind"] = "invalid", detail?: EngineError["detail"]): never {
  const e: EngineError = { code, op, message, kind, detail, retrySafe: kind !== "unknown", next: "Check the arguments against types.ts." };
  throw e;
}

type Db = {
  exercises: Exercise[]; machines: Machine[]; metrics: Metric[]; sessions: Session[]; blocks: SessionExercise[];
  sets: SetLog[]; routines: Routine[]; rExercises: RoutineExercise[]; rSets: RoutineSet[]; measurements: Measurement[];
  prefs: UserPrefs; favorites: Set<Id>; units: Map<Id, "kg" | "lb" | null>;
  tracked: Map<Id, boolean>;
};

const base = (t: Ms) => ({ createdAt: t, updatedAt: t, deletedAt: null as Ms | null });

function ex(name: string, muscles: [string, "primary" | "secondary"][], type = "weight_reps", equipment = "barbell", mechanic = "compound", laterality = "bilateral"): Exercise {
  const id = nid("ex");
  return {
    id, ...base(0), ownerId: null, createdBy: null, name, tags: null, isCustom: false, machineId: null, jointActions: null,
    muscleTargets: muscles.map(([muscle, role]) => ({ muscle, role })), imageUrl: null, exerciseType: type, equipment,
    instructions: ["Set up.", "Brace.", "Lift under control."], imageUrls: null, mechanic, movementPattern: null,
    laterality, defaultRepsMin: 5, defaultRepsMax: 8, defaultRestSec: null, notes: null, aliases: null, mediaPath: null, mediaType: null,
  };
}

function seed(): Db {
  const bench = ex("Barbell Bench Press", [["chest", "primary"], ["triceps", "secondary"], ["front_delts", "secondary"]]);
  const ohp = ex("Overhead Press", [["front_delts", "primary"], ["triceps", "secondary"]]);
  const row = ex("Barbell Row", [["lats", "primary"], ["biceps", "secondary"], ["rear_delts", "secondary"]]);
  const pull = ex("Pull-up", [["lats", "primary"], ["biceps", "secondary"]], "bodyweight_reps", "bodyweight");
  const squat = ex("Back Squat", [["quads", "primary"], ["glutes", "secondary"]]);
  const rdl = ex("Romanian Deadlift", [["hamstrings", "primary"], ["glutes", "secondary"]]);
  const curl = ex("Dumbbell Curl", [["biceps", "primary"]], "weight_reps", "dumbbell", "isolation", "unilateral");
  const exercises = [bench, ohp, row, pull, squat, rdl, curl];
  const pushR: Routine = { id: nid("rt"), ...base(0), name: "Push", folderId: null, position: 0, description: null };
  const pullR: Routine = { id: nid("rt"), ...base(0), name: "Pull", folderId: null, position: 1, description: null };
  const legsR: Routine = { id: nid("rt"), ...base(0), name: "Legs", folderId: null, position: 2, description: null };
  const rEx: RoutineExercise[] = [];
  const rSets: RoutineSet[] = [];
  const plan = (r: Routine, items: [Exercise, number, number, number][]) =>
    items.forEach(([e, n, wKg, reps], i) => {
      const re: RoutineExercise = { id: nid("re"), ...base(0), routineId: r.id, exerciseId: e.id, orderIndex: i, supersetGroup: null, restSec: null, note: null, repClass: null };
      rEx.push(re);
      for (let s = 1; s <= n; s++)
        rSets.push({ id: nid("rs"), ...base(0), routineExerciseId: re.id, setNo: s, setType: "normal", targetWeightKg: wKg, targetReps: reps, targetRepsMax: reps + 2, targetDurationSec: null, targetDistanceM: null, targetRirMin: 1, targetRirMax: 2, laterality: null });
    });
  plan(pushR, [[bench, 4, 80, 6], [ohp, 3, 45, 8]]);
  plan(pullR, [[row, 4, 70, 8], [pull, 3, 0, 8], [curl, 3, 14, 10]]);
  plan(legsR, [[squat, 4, 100, 5], [rdl, 3, 90, 8]]);
  const metrics: Metric[] = [
    { id: nid("mt"), ...base(0), ownerId: null, name: "Sleep", type: "number", scope: "session", unit: "h", exerciseIds: null },
    { id: nid("mt"), ...base(0), ownerId: null, name: "Stress", type: "scale", scope: "session", unit: null, exerciseIds: null },
  ];
  const db: Db = {
    exercises, machines: [], metrics, sessions: [], blocks: [], sets: [], routines: [pushR, pullR, legsR], rExercises: rEx, rSets,
    measurements: [], favorites: new Set([bench.id]), units: new Map(), tracked: new Map(metrics.map((m) => [m.id, true])),
    prefs: {
      id: nid("up"), ...base(0), includeWarmupsInStats: false, defaultRestSec: null, previousValuesScope: "any", bodyDiagram: "neutral",
      plateConfig: null, displayName: "Demo", bio: null, goal: "build", trainingStatus: "intermediate", exerciseGrouping: "region",
      coachEnabled: true, coachRulesOff: null, showEvidenceLabels: true, hardSetRirMax: 3, weightUnit: "kg", distanceUnit: "km", measurementUnit: "cm",
    },
  };
  // history: 14 sessions, newest ~1 day ago, rotating push/pull/legs, slow progression
  const cycle = [pushR, pullR, legsR];
  for (let i = 0; i < 14; i++) {
    const r = cycle[i % 3]!;
    const start = NOW_FIXED - (14 - i) * 3 * DAY * 0.5 - DAY * 1.2;
    const s: Session = {
      id: nid("se"), ...base(start), title: r.name, startedAt: start, endedAt: start + 62 * 60_000, conditionValues: { [metrics[0]!.id]: 7 + (i % 3) * 0.5 },
      notes: null, routineId: r.id, pausedMs: 0, shareSlug: null,
    };
    db.sessions.push(s);
    for (const re of rEx.filter((x) => x.routineId === r.id)) {
      const b: SessionExercise = {
        id: nid("sx"), ...base(start), sessionId: s.id, exerciseId: re.exerciseId, orderIndex: re.orderIndex, supersetGroup: null, restSec: null, note: null,
        routineExerciseId: re.id, plannedRepsMin: 6, plannedRepsMax: 8, plannedRirMin: 1, plannedRirMax: 2, plannedSets: rSets.filter((x) => x.routineExerciseId === re.id).length,
        plannedLoadKg: null, plannedFirstSetMax: false, plannedIsDeload: false, prescriptionRuleId: "C2c-progress", snapshotSource: "start",
      };
      db.blocks.push(b);
      const tmpl = rSets.filter((x) => x.routineExerciseId === re.id);
      tmpl.forEach((t, k) => {
        const w = (t.targetWeightKg ?? 0) + Math.floor(i / 3) * 2.5;
        db.sets.push(mkSet(b.id, k + 1, w, (t.targetReps ?? 8) - (k > 1 ? 1 : 0), start + (k + 1) * 150_000));
      });
    }
  }
  // measurements weekly
  for (let w = 0; w < 8; w++) {
    const d = new Date(NOW_FIXED - (7 - w) * 7 * DAY);
    const day = d.toISOString().slice(0, 10);
    db.measurements.push({ id: nid("ms"), ...base(d.getTime()), measuredOn: day, photoPath: null, bodyweightKg: 82.4 - w * 0.15, bodyfatPct: null, neckCm: null, shouldersCm: null, chestCm: null, waistCm: 84 - w * 0.1, abdomenCm: null, hipsCm: null, bicepLCm: null, bicepRCm: null, forearmLCm: null, forearmRCm: null, thighLCm: null, thighRCm: null, calfLCm: null, calfRCm: null });
  }
  // open session: Push, 1 set logged on first block
  const t0 = NOW_FIXED - 14 * 60_000;
  const open: Session = { id: nid("se"), ...base(t0), title: "Push", startedAt: t0, endedAt: null, conditionValues: null, notes: null, routineId: pushR.id, pausedMs: 0, shareSlug: null };
  db.sessions.push(open);
  for (const re of rEx.filter((x) => x.routineId === pushR.id)) {
    const b: SessionExercise = {
      id: nid("sx"), ...base(t0), sessionId: open.id, exerciseId: re.exerciseId, orderIndex: re.orderIndex, supersetGroup: null, restSec: null, note: null, routineExerciseId: re.id,
      plannedRepsMin: 6, plannedRepsMax: 8, plannedRirMin: 1, plannedRirMax: 2, plannedSets: rSets.filter((x) => x.routineExerciseId === re.id).length,
      plannedLoadKg: 85, plannedFirstSetMax: false, plannedIsDeload: false, prescriptionRuleId: "C2c-progress", snapshotSource: "start",
    };
    db.blocks.push(b);
    if (re.orderIndex === 0) db.sets.push(mkSet(b.id, 1, 85, 6, t0 + 120_000));
  }
  return db;
}

function mkSet(blockId: Id, setNo: number, w: number, reps: number, t: Ms, extra: Partial<SetLog> = {}): SetLog {
  return {
    id: nid("st"), ...base(t), sessionExerciseId: blockId, setNo, setType: "normal", weightKg: w, reps, durationSec: null, distanceM: null,
    rir: 2, rirMin: 2, rirMax: 2, rpe: null, note: null, restSec: setNo > 1 ? 150 : null, metricValues: null, completed: true, side: null,
    plannedRirMin: 1, plannedRirMax: 2, ...extra,
  };
}

export type FakeOptions = { /** start signed-in with local data (default true). false = first-launch state. */ signedIn?: boolean; now?: () => Ms };

export function createFakeEngine(opts: FakeOptions = {}): Engine {
  const clock = opts.now ?? (() => NOW_FIXED);
  let db: Db = seed();
  let userId: string | null = opts.signedIn === false ? null : USER;
  let seq = 0;
  let booted = false;
  let pending = 0;
  const subs = new Set<(e: ChangeEvent) => void>();
  const syncSubs = new Set<(s: SyncStatus) => void>();
  const emit = (tables: string[], source: ChangeEvent["source"] = "local") => {
    const e = { seq: ++seq, tables, source };
    subs.forEach((f) => f(e));
  };
  const write = (tables: string[], n = 1) => { pending += n; emit(tables); };
  const status = (state: SyncStatus["state"] = "idle"): SyncStatus => ({
    state: userId ? state : "signed_out", pendingOps: pending, deadOps: 0, lastPushAt: clock() - 60_000, lastPullAt: clock() - 60_000,
    snapshot: { done: true, progress: 1, label: "" }, lastError: null,
  });

  let gapFolders: RoutineFolder[] = [];
  let gapPrograms: Program[] = [];
  /** gap-plan methods (preview/build/trainer/parse/meter): small canned read models so the UI runs offline; the real logic is frog-domain via crates/frog-core/src/engine/plan.rs. */
  const gapPlanHandlers = (): Partial<Record<MethodName, H>> => ({
    "program.preview": ({ answers, templateId, overrides = [] }: { answers: any; templateId?: string; overrides?: any[] }) => {
      const days = answers.schedule.kind === "weekdays" ? answers.schedule.days.length : 3.5;
      if (!templateId && answers.schedule.kind === "weekdays" && days > 3) return { kind: "legacy", sessionsPerWeek: days };
      const removed = new Set(overrides.filter((o) => o.remove).map((o) => o.slot));
      const slots = [["bench", "Barbell Bench Press", "Horizontal press", "Chest", 3], ["ohp", "Overhead Press", "Vertical press", "Shoulders", 3], ["row", "Barbell Row", "Horizontal pull", "Back", 4], ["curl", "Dumbbell Curl", "Elbow flexion", "Arms", 3], ["squat", "Back Squat", "Knee extension", "Legs", 4]] as const;
      const s = slots.filter((x) => !removed.has(x[0])).map(([slot, name, j, r, n]) => {
        const o = overrides.find((y) => y.slot === slot) ?? {};
        const ex = o.exerciseId ? exOf(o.exerciseId) : db.exercises.find((e) => e.name === name) ?? null;
        return { slot, groupJoint: j, groupRegion: r, exerciseId: ex?.id ?? null, exerciseName: ex?.name ?? null, why: "Stable lift, good stimulus-to-fatigue.", sets: o.sets ?? n, reps: o.reps ?? [4, 8], rir: o.rir ?? [1, 3], restSec: [120, 180], rules: ["R8b"] };
      });
      const weekly = [["chest", "Chest", 11.5], ["back", "Back", 14], ["quads", "Quads", 8], ["biceps", "Biceps", 6.5], ["front_delts", "Front delts", 12]].map(([muscle, label, total]) => ({ muscle: muscle as string, label: label as string, direct: total as number, indirect: 0, total: total as number }));
      return {
        kind: "template", recommended: !templateId,
        template: { id: templateId ?? "frog-default", name: templateId === "research-a" ? "Research A" : "Frog default", summary: "Top set first, 4-8 reps, 1-3 RIR, every other day.", short: "Oliver's method", goal: answers.goal, philosophy: { firstSet: "top", repBias: "heavy", grouping: "joint_action" }, deloadEveryWeeks: 6, fixed: null },
        sessions: [{ id: "s1", name: "Full body", slots: s }], weekly, perSession: [{ id: "s1", name: "Full body", totalSets: s.reduce((a, x) => a + x.sets, 0), topMuscle: "back", topSets: 4 }],
        minutes: [{ session: "s1", min: 55, max: 70 }], findings: [{ code: "WEEKLY_LOW", severity: "heads-up", message: "Quads are at 8 fractional sets a week, under the 10 starting band.", rule: "R6", muscle: "quads", session: null, slot: null, fix: { label: "Add a set to Back Squat", patch: [{ slot: "squat", sets: 5 }] } }],
        unresolved: [], fitPatch: [], sessionsPerWeek: days,
      };
    },
    "program.swapOptions": () => db.exercises.slice(0, 5).map((e) => ({ exerciseId: e.id, name: e.name, equipment: e.equipment, sameRegion: false, sharedActions: [] })),
    "program.build": ({ templateId, regenerateProgramId }: { templateId?: string; regenerateProgramId?: Id }) => {
      let f = regenerateProgramId ? gapFolders.find((x) => x.id === gapPrograms.find((p) => p.id === regenerateProgramId)?.folderId) : undefined;
      if (!f) { f = { id: nid("rf"), ...base(clock()), name: templateId === "research-a" ? "Research A" : "Frog default", position: gapFolders.length }; gapFolders.push(f); }
      db.routines.filter((r) => r.folderId === f!.id).forEach((r) => { r.deletedAt = clock(); });
      const ids: Id[] = [];
      for (const [name, items] of [["Upper", [0, 1, 2]], ["Lower", [4, 5]]] as const) {
        const r: Routine = { id: nid("rt"), ...base(clock()), name: `${f.name} · ${name}`, folderId: f.id, position: db.routines.length, description: null };
        db.routines.push(r); ids.push(r.id);
        items.forEach((xi, i) => { const re: RoutineExercise = { id: nid("re"), ...base(clock()), routineId: r.id, exerciseId: db.exercises[xi]!.id, orderIndex: i, supersetGroup: null, restSec: null, note: null, repClass: null }; db.rExercises.push(re); for (let k = 1; k <= 3; k++) db.rSets.push({ id: nid("rs"), ...base(clock()), routineExerciseId: re.id, setNo: k, setType: "normal", targetWeightKg: 60, targetReps: 6, targetRepsMax: 8, targetDurationSec: null, targetDistanceM: null, targetRirMin: 1, targetRirMax: 3, laterality: null }); });
      }
      let p = gapPrograms.find((x) => x.id === regenerateProgramId);
      if (!p) { gapPrograms.forEach((x) => { x.active = false; }); p = { id: nid("pg"), ...base(clock()), source: "library", libraryKey: `builder:${templateId ?? "frog-default"}`, config: {}, folderId: f.id, active: true }; gapPrograms.push(p); }
      write(["programs", "routines", "routine_folders", "routine_exercises", "routine_sets"]); return { program: p, folderId: f.id, routineIds: ids };
    },
    "trainer.alternatives": () => db.exercises.slice(0, 5).map((e) => ({ exerciseId: e.id, name: e.name, equipment: e.equipment, sameRegion: true, sharedActions: [] })),
    "trainer.applyProgression": ({ routineId }: { routineId: Id }) => { const res = db.rExercises.filter((x) => x.routineId === routineId); let n = 0; for (const re of res) for (const st of db.rSets.filter((x) => x.routineExerciseId === re.id)) if (st.targetWeightKg != null) { st.targetWeightKg += 2.5; n++; } write(["routine_sets"]); return { changed: n }; },
    "routine.parse": ({ text }: { text: string }) => {
      const lines: any[] = [], unparsed: string[] = [];
      for (const raw of text.split("\n")) { const t = raw.trim(); if (!t) continue; const m = t.match(/^(.*?)\s+(\d+)\s*[x×]\s*(\d+)(?:-(\d+))?$/i); if (!m) { unparsed.push(t); continue; } const hit = db.exercises.find((e) => e.name.toLowerCase().includes(m[1]!.toLowerCase())); lines.push({ rawName: m[1], sets: +m[2]!, reps: +m[3]!, repsMax: m[4] ? +m[4] : null, match: hit ? { exerciseId: hit.id, name: hit.name } : null }); }
      return { name: null, lines, unparsed, overflow: 0 };
    },
    "routine.meter": ({ draft }: { draft: any }) => { const n = draft.exercises.reduce((a: number, e: any) => a + e.sets.length, 0); return n ? { rows: [{ muscle: "chest", label: "Chest", total: n * 1.5, direct: n }, { muscle: "back", label: "Back", total: 9, direct: 9 }, { muscle: "quads", label: "Quads", total: 4, direct: 4 }], inBand: 1, headsUps: [{ message: "Quads are under 10 sets a week.", rule: "R6" }] } : null; },
  });

  const units = (): Units => ({ weight: db.prefs.weightUnit ?? "kg", distance: db.prefs.distanceUnit ?? "km", measurement: db.prefs.measurementUnit ?? "cm" });
  const exOf = (id: Id) => db.exercises.find((e) => e.id === id)!;
  const lite = (e: Exercise): ExerciseLite => ({
    id: e.id, name: e.name, exerciseType: e.exerciseType, laterality: e.laterality === "unilateral" ? "unilateral" : "bilateral",
    muscleTargets: e.muscleTargets ?? [], machineId: e.machineId, isCustom: e.isCustom, favorite: db.favorites.has(e.id), weightUnit: db.units.get(e.id) ?? null, mediaPath: e.mediaPath,
  });
  const logged = (s: SetLog): LoggedSet => ({
    id: s.id, setNo: s.setNo, setType: s.setType, weightKg: s.weightKg, reps: s.reps, durationSec: s.durationSec, distanceM: s.distanceM, rir: s.rir, rirMin: s.rirMin,
    rirMax: s.rirMax, rpe: s.rpe, note: s.note, restSec: s.restSec, side: s.side, plannedRirMin: s.plannedRirMin, plannedRirMax: s.plannedRirMax, metricValues: s.metricValues, createdAt: s.createdAt,
  });
  const live = <T extends { deletedAt: Ms | null }>(a: T[]) => a.filter((x) => x.deletedAt == null);
  const setsOf = (blockId: Id) => live(db.sets).filter((s) => s.sessionExerciseId === blockId).sort((a, b) => a.setNo - b.setNo);

  const ghost = (exerciseId: Id, excludeBlock?: Id): GhostSet[] => {
    const prior = live(db.blocks)
      .filter((b) => b.exerciseId === exerciseId && b.id !== excludeBlock)
      .map((b) => ({ b, s: db.sessions.find((x) => x.id === b.sessionId)! }))
      .filter((x) => x.s.endedAt != null)
      .sort((a, b) => b.s.startedAt - a.s.startedAt)[0];
    return prior ? setsOf(prior.b.id).map((s) => ({ weightKg: s.weightKg, reps: s.reps, rir: s.rir })) : [];
  };

  const prefillFor = (b: SessionExercise, sets: SetLog[], g: GhostSet[]): Prefill => {
    const last = sets[sets.length - 1];
    const n = sets.length;
    const g0 = g[Math.min(n, g.length - 1)];
    const of = b.plannedSets;
    const prevRir = last?.rir ?? last?.rirMin ?? null;
    const rirSrc: [number | null | undefined, NonNullable<Prefill["rirSource"]>][] = [[prevRir, "session"], [g0?.rir, "last"], [b.plannedRirMin, "plan"]];
    const hit = rirSrc.find(([r]) => r != null);
    return {
      setNo: n + 1, setType: "normal", side: null,
      weightKg: last?.weightKg ?? b.plannedLoadKg ?? g0?.weightKg ?? null, reps: last?.reps ?? b.plannedRepsMin ?? g0?.reps ?? null,
      rir: hit ? (hit[0] as number) : null, rirSource: hit?.[1], durationSec: null, distanceM: null, source: last ? "last-set" : b.plannedLoadKg != null ? "plan" : g0 ? "ghost" : "none", done: n, of,
    };
  };

  const blockView = (b: SessionExercise): SessionBlockView => {
    const e = exOf(b.exerciseId);
    const sets = setsOf(b.id);
    const g = ghost(b.exerciseId, b.id);
    const re = b.routineExerciseId ? db.rExercises.find((x) => x.id === b.routineExerciseId) : null;
    const tmpl = re ? db.rSets.filter((s) => s.routineExerciseId === re.id) : [];
    const best = live(db.sets).filter((s) => db.blocks.find((x) => x.id === s.sessionExerciseId)?.exerciseId === e.id && s.sessionExerciseId !== b.id && s.weightKg != null && s.reps != null);
    const bestE = best.reduce((m, s) => Math.max(m, e1rm(s.weightKg!, s.reps!)), 0);
    return {
      id: b.id, orderIndex: b.orderIndex, supersetGroup: b.supersetGroup, restSec: b.restSec, note: b.note, routineExerciseId: b.routineExerciseId,
      exercise: lite(e), machine: null,
      snapshot: {
        plannedRepsMin: b.plannedRepsMin ?? null, plannedRepsMax: b.plannedRepsMax ?? null, plannedRirMin: b.plannedRirMin ?? null, plannedRirMax: b.plannedRirMax ?? null,
        plannedSets: b.plannedSets ?? null, plannedLoadKg: b.plannedLoadKg ?? null, plannedFirstSetMax: b.plannedFirstSetMax ?? null, plannedIsDeload: b.plannedIsDeload ?? null,
        prescriptionRuleId: b.prescriptionRuleId ?? null, snapshotSource: (b.snapshotSource as "start" | "backfill" | null) ?? null,
      },
      planned: tmpl.map((t) => ({ setNo: t.setNo, setType: t.setType, weightKg: b.plannedLoadKg ?? t.targetWeightKg, repsMin: t.targetReps, repsMax: t.targetRepsMax, rirMin: t.targetRirMin, rirMax: t.targetRirMax, durationSec: null, distanceM: null, laterality: t.laterality })),
      sets: sets.map(logged), ghost: g, lastNote: null, prefill: prefillFor(b, sets, g),
      pr: { bestE1rmKg: bestE || null, bestWeightKg: best.reduce((m, s) => Math.max(m, s.weightKg!), 0) || null, bestRepsAtWeight: [] },
      prescription: b.plannedLoadKg != null ? `${b.plannedSets}×${b.plannedRepsMin}-${b.plannedRepsMax} @ ${b.plannedLoadKg} kg` : null, nudge: null,
    };
  };

  const conditions = (): ConditionDef[] =>
    db.metrics.filter((m) => m.scope === "session").map((m) => ({ metricId: m.id, name: m.name, type: m.type, unit: m.unit, tracked: db.tracked.get(m.id) ?? true }));

  // ── the Rust store's start / edit / finish rules (store/ops_session.rs) ──
  const openSession = (except?: Id) =>
    live(db.sessions).filter((s) => s.endedAt == null && s.id !== except).sort((a, b) => b.startedAt - a.startedAt || b.createdAt - a.createdAt)[0] ?? null;
  const refuseIfOpen = (op: string, except?: Id) => {
    const open = openSession(except);
    if (open) fail("SESSION_OPEN", op, "Another workout is still open.", "invalid", { openSessionId: open.id });
  };
  const checkStart = (op: string, start: Ms) => {
    if (start > clock() + 60_000) fail("INVALID_ARGS", op, "The start can't be in the future.");
  };
  const checkEnd = (op: string, start: Ms, end: Ms) => {
    if (end < start) fail("INVALID_ARGS", op, "The end can't be before the start.");
    if (end > clock() + 60_000) fail("INVALID_ARGS", op, "The end can't be in the future.");
  };
  const needsEnd = (s: Session) => {
    const day = (ms: Ms) => { const d = new Date(ms); return d.getFullYear() * 10_000 + d.getMonth() * 100 + d.getDate(); };
    return s.createdAt - s.startedAt > 6 * 3_600_000 && day(s.startedAt) < day(s.createdAt);
  };
  const endOf = (op: string, s: Session, given?: Ms): Ms => {
    if (given != null) { checkEnd(op, s.startedAt, given); return given; }
    if (s.endedAt != null) return s.endedAt;
    if (needsEnd(s)) fail("END_REQUIRED", op, "This workout was logged for an earlier day, so it needs an end time.");
    return Math.max(clock(), s.startedAt);
  };

  const sessionView = (id: Id): SessionView | null => {
    const s = db.sessions.find((x) => x.id === id && x.deletedAt == null);
    if (!s) return null;
    const blocks = live(db.blocks).filter((b) => b.sessionId === id).sort((a, b) => a.orderIndex - b.orderIndex).map(blockView);
    const resume = Math.max(0, blocks.findIndex((b) => b.prefill.of == null || b.prefill.done < (b.prefill.of ?? 0)));
    const r = s.routineId ? db.routines.find((x) => x.id === s.routineId) : null;
    return {
      session: s, routine: r ? { id: r.id, name: r.name } : null, blocks, units: units(), plateConfig: db.prefs.plateConfig, conditions: conditions(),
      setMetrics: [], media: [], finishNeedsEndedAt: s.endedAt == null && needsEnd(s), resumeBlockIndex: resume, workMs: Math.max(0, (s.endedAt ?? clock()) - s.startedAt - s.pausedMs), liveRecords: true,
    };
  };

  const summary = (id: Id): PostSaveSummary | null => {
    const s = db.sessions.find((x) => x.id === id);
    if (!s) return null;
    const sets = live(db.sets).filter((x) => live(db.blocks).some((b) => b.id === x.sessionExerciseId && b.sessionId === id));
    return { sessionId: id, durationMs: (s.endedAt ?? clock()) - s.startedAt - s.pausedMs, setCount: sets.length, volumeKg: sets.reduce((a, x) => a + (x.weightKg ?? 0) * (x.reps ?? 0), 0), prs: [], vsPlan: null, routineUpdated: false };
  };

  const historyRow = (s: Session): HistoryRow => {
    const bl = live(db.blocks).filter((b) => b.sessionId === s.id);
    const sets = bl.flatMap((b) => setsOf(b.id));
    return {
      id: s.id, title: s.title, startedAt: s.startedAt, endedAt: s.endedAt, durationMs: (s.endedAt ?? clock()) - s.startedAt - s.pausedMs,
      exerciseNames: bl.map((b) => exOf(b.exerciseId).name), setCount: sets.length, volumeKg: sets.reduce((a, x) => a + (x.weightKg ?? 0) * (x.reps ?? 0), 0), prCount: 0, mediaCount: 0,
    };
  };
  const finished = () => live(db.sessions).filter((s) => s.endedAt != null).sort((a, b) => b.startedAt - a.startedAt);

  const bwSeries = (): SeriesPoint[] => db.measurements.filter((m) => m.bodyweightKg != null).map((m) => ({ t: Date.parse(m.measuredOn), v: m.bodyweightKg! }));

  const weekMuscles = () => {
    const since = clock() - 7 * DAY;
    const acc = new Map<string, number>();
    for (const s of live(db.sessions).filter((x) => x.startedAt >= since)) {
      for (const b of live(db.blocks).filter((x) => x.sessionId === s.id)) {
        const n = setsOf(b.id).filter((x) => x.setType !== "warmup").length;
        for (const m of exOf(b.exerciseId).muscleTargets ?? []) acc.set(m.muscle, (acc.get(m.muscle) ?? 0) + n * (m.role === "primary" ? 1 : 0.5));
      }
    }
    return [...acc].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([muscle, sets]) => ({ muscle, label: muscle.replace(/_/g, " "), sets }));
  };

  const today = (): TodayView => {
    const act = openSession();
    const last = finished()[0] ?? null;
    const lastRoutine = last?.routineId ?? null;
    const idx = db.routines.findIndex((r) => r.id === lastRoutine);
    const next = db.routines[(idx + 1) % db.routines.length]!;
    const rows = db.rExercises.filter((r) => r.routineId === next.id).map((re) => {
      const sets = db.rSets.filter((s) => s.routineExerciseId === re.id);
      return { exerciseId: re.exerciseId, exerciseName: exOf(re.exerciseId).name, sets: sets.length, reps: `${sets[0]?.targetReps}-${sets[0]?.targetRepsMax}`, rir: "1-2", loadKg: sets[0]?.targetWeightKg ?? null, ruleId: "C2c-progress", isDeload: false };
    });
    return {
      date: new Date(clock()).toISOString().slice(0, 10), now: clock(), units: units(),
      activeSession: act ? { id: act.id, title: act.title, startedAt: act.startedAt, routineId: act.routineId, setCount: live(db.blocks).filter((b) => b.sessionId === act.id).reduce((n, b) => n + setsOf(b.id).length, 0), blockCount: live(db.blocks).filter((b) => b.sessionId === act.id).length } : null,
      suggestion: { routineId: next.id, routineName: next.name, reason: "Next in your rotation", rows, estMinutes: 55, restartGapDays: null },
      routines: db.routines.map((r) => ({ id: r.id, name: r.name, folderId: r.folderId, lastPerformedAt: finished().find((s) => s.routineId === r.id)?.startedAt ?? null, exerciseCount: db.rExercises.filter((x) => x.routineId === r.id).length })),
      readiness: conditions(), coachCards: [{ id: "c1", ruleId: "C2c-progress", title: "Bench is ready for a small step up", body: "You hit the top of the range for 2 sessions.", exerciseId: db.exercises[0]!.id, evidence: "Progressive overload" }],
      weekMuscles: weekMuscles(), lastSession: last ? { id: last.id, title: last.title, startedAt: last.startedAt } : null, streakWeeks: 7, sessionCount: finished().length,
    };
  };

  const progress = (segment: "overview" | "strength" | "lab", range: "4w" | "12w" | "6m" | "1y" | "all" | "block"): ProgressView => {
    if (segment === "overview") {
      const weekly: SeriesPoint[] = [];
      for (let w = 7; w >= 0; w--) {
        const a = clock() - (w + 1) * 7 * DAY, z = clock() - w * 7 * DAY;
        const vol = finished().filter((s) => s.startedAt >= a && s.startedAt < z).reduce((n, s) => n + historyRow(s).volumeKg, 0);
        weekly.push({ t: z, v: vol });
      }
      return {
        segment, range,
        tiles: [
          { id: "sessions", label: "Sessions", value: String(finished().length), delta: 2, deltaLabel: "vs prior 4w", series: weekly.map((p, i) => ({ t: p.t, v: 2 + (i % 2) })) },
          { id: "volume", label: "Volume", value: `${Math.round(weekly[weekly.length - 1]!.v / 1000)} t`, delta: 5, deltaLabel: "vs last week", series: weekly },
        ],
        muscleSets: weekMuscles().map((m) => ({ ...m, target: [10, 20] as [number, number], band: (m.sets < 10 ? "low" : m.sets > 20 ? "high" : "ok") as "low" | "ok" | "high" })),
        weeklyVolume: weekly, bodyweight: bwSeries(), rirCoverage: { coverage: 0.72, n: 130 }, notCounted: { noRirSets: 6, unmapped: 2 },
      };
    }
    if (segment === "strength") {
      return {
        segment, range,
        lifts: db.exercises.filter((e) => live(db.blocks).some((b) => b.exerciseId === e.id)).map((e) => {
          const pts = live(db.blocks).filter((b) => b.exerciseId === e.id).map((b) => ({ s: db.sessions.find((x) => x.id === b.sessionId)!, sets: setsOf(b.id) })).filter((x) => x.s.endedAt != null && x.sets.length)
            .sort((a, b) => a.s.startedAt - b.s.startedAt).map((x) => ({ t: x.s.startedAt, v: Math.max(...x.sets.map((s) => e1rm(s.weightKg ?? 0, s.reps ?? 0))) }));
          return { exerciseId: e.id, name: e.name, bestE1rmKg: pts.length ? Math.max(...pts.map((p) => p.v)) : null, deltaKg: pts.length > 1 ? pts[pts.length - 1]!.v - pts[0]!.v : null, stalled: false, series: pts, lastRirs: pts.slice(-5).map((_, i) => (i % 4 === 3 ? null : 1 + (i % 3))) };
        }),
      };
    }
    return { segment, range, findings: [{ id: "f1", kind: "condition", title: "You lift more after 8h+ sleep", body: "Top sets are 3% heavier after 8 hours of sleep.", confidence: "medium", evidenceLabel: "Observational", exerciseId: null, metricId: db.metrics[0]!.id, sampleSize: 12, detail: {} }], teaser: null };
  };

  // ───────────── handlers ─────────────
  type H = (a: any) => unknown;
  const noop: H = () => undefined;
  const touchRow = <T extends { updatedAt: Ms }>(r: T): T => { r.updatedAt = clock(); return r; };
  const H: Partial<Record<MethodName, H>> = {
    "meta.version": () => ({ engine: "fake-0.1", schema: 1, seed: "fake" }),
    "auth.check": ({ sub }) => ({ mismatch: userId != null && userId !== sub, storedUserId: userId, unpushedOps: pending }),
    "auth.signIn": ({ sub }) => { const wiped = userId != null && userId !== sub; if (wiped) db = seed(); userId = sub; emit(["*"], wiped ? "wipe" : "sync"); return { userId: sub, wiped }; },
    "auth.signOut": () => { const dropped = pending; userId = null; pending = 0; emit(["*"], "wipe"); return { wiped: true, droppedOps: dropped }; },
    "sync.status": () => status(),
    "sync.deadOps": () => [],
    "sync.retryDead": () => ({ requeued: 0 }),
    "sync.discardDead": () => ({ discarded: 0 }),

    "today.get": today,
    "session.get": ({ sessionId }) => sessionView(sessionId),
    "session.active": () => openSession(),
    "session.spotlight": ({ sessionExerciseId }) => {
      const b = db.blocks.find((x) => x.id === sessionExerciseId);
      if (!b) return null;
      const v = blockView(b);
      return { block: v, recent: finished().slice(0, 4).map((s) => ({ sessionId: s.id, startedAt: s.startedAt, topSet: { weightKg: 80, reps: 6 }, setCount: 4 })), e1rmTrend: [], records: [{ label: "Best e1RM", value: `${Math.round(v.pr.bestE1rmKg ?? 0)} kg`, at: clock() - 9 * DAY }] };
    },
    "session.summary": ({ sessionId }) => summary(sessionId),
    "history.page": ({ cursor, limit = 20 }) => {
      const all = finished();
      const from = cursor ? Number(cursor) : 0;
      const rows = all.slice(from, from + limit).map(historyRow);
      return { rows, nextCursor: from + limit < all.length ? String(from + limit) : null, total: all.length };
    },
    "history.detail": ({ sessionId }): HistoryDetailView | null => {
      const s = db.sessions.find((x) => x.id === sessionId);
      if (!s) return null;
      const r = s.routineId ? db.routines.find((x) => x.id === s.routineId) : null;
      const row = historyRow(s);
      return {
        session: s, routine: r ? { id: r.id, name: r.name } : null,
        blocks: live(db.blocks).filter((b) => b.sessionId === sessionId).sort((a, b) => a.orderIndex - b.orderIndex).map((b) => ({ id: b.id, exercise: lite(exOf(b.exerciseId)), supersetGroup: b.supersetGroup, note: b.note, sets: setsOf(b.id).map(logged), prs: [] as PrHit[], bestE1rmKg: Math.max(0, ...setsOf(b.id).map((x) => e1rm(x.weightKg ?? 0, x.reps ?? 0))) || null })),
        totals: { durationMs: row.durationMs, setCount: row.setCount, volumeKg: row.volumeKg, prCount: 0 },
        conditions: Object.entries(s.conditionValues ?? {}).map(([k, v]) => ({ metricId: k, name: db.metrics.find((m) => m.id === k)?.name ?? "?", unit: db.metrics.find((m) => m.id === k)?.unit ?? null, value: v as Json })),
        media: [], vsPlan: null, units: units(),
      };
    },
    "history.calendar": ({ month }): CalendarMonth => ({
      month,
      days: finished().filter((s) => new Date(s.startedAt).toISOString().startsWith(month)).map((s) => ({ date: new Date(s.startedAt).toISOString().slice(0, 10), sessionIds: [s.id], setCount: historyRow(s).setCount, label: s.title })),
    }),
    "progress.get": ({ segment, range }) => progress(segment, range),
    "findings.get": () => ({ findings: (progress("lab", "all") as Extract<ProgressView, { segment: "lab" }>).findings, recommendations: [], minSessions: 10, sessionCount: finished().length }),
    "records.get": () => {
      const rows = db.exercises.slice(0, 4).map((e, i) => ({ exerciseId: e.id, exerciseName: e.name, kind: (["e1rm", "weight", "reps", "volume"] as const)[i % 4]!, valueKg: 80 + i * 10, reps: 5, at: clock() - (i + 2) * DAY, sessionId: finished()[i]?.id ?? "" }));
      return { records: rows, recent: rows.slice(0, 2), total: rows.length };
    },
    "stats.get": ({ weekOffset = 0 }) => {
      const ws = clock() - ((new Date(clock()).getDay() + 6) % 7) * DAY + weekOffset * 7 * DAY;
      const m = (rows: [string, string, number][]) => rows.map(([muscle, label, sets]) => ({ muscle, label, sets }));
      return {
        consistency: Array.from({ length: 12 }, (_, i) => ({ weekStart: clock() - (11 - i) * 7 * DAY, sessions: [3, 4, 2, 3, 0, 4, 3, 3, 2, 4, 3, 1][i]! })),
        weekOffset, weekStart: ws, weekEnd: ws + 7 * DAY,
        weekMuscles: weekOffset < -3 ? [] : m([["pecs", "Pecs", 12 + weekOffset], ["lats", "Lats", 10], ["quads", "Quads", 9], ["biceps", "Biceps", 6]]),
        last7: m([["pecs", "Pecs", 12], ["lats", "Lats", 10], ["quads", "Quads", 9], ["biceps", "Biceps", 6], ["side-delts", "Side delts", 5]]),
        distribution: [["chest", "Chest", 40, 32], ["back", "Back", 44, 48], ["legs", "Legs", 30, 36], ["shoulders", "Shoulders", 18, 14], ["arms", "Arms", 20, 22]].map(([region, label, sets, prevSets]) => ({ region: region as string, label: label as string, sets: sets as number, prevSets: prevSets as number })),
        favorites: db.exercises.slice(0, 5).map((e, i) => ({ exerciseId: e.id, name: e.name, sessions: 20 - i * 3 })),
        sessionCount: finished().length,
      };
    },
    "report.monthly": ({ month }) => ({
      month, sessions: 12, sets: 140, volumeKg: 52000, prCount: 3,
      topExercises: db.exercises.slice(0, 4).map((e, i) => ({ exerciseId: e.id, name: e.name, sets: 24 - i * 4 })),
      muscleSets: [["chest", 28], ["lats", 24], ["quads", 22], ["front-delts", 14], ["biceps", 12], ["abs", 8]].map(([muscle, sets]) => ({ muscle: muscle as string, sets: sets as number })),
      narrative: ["12 sessions, 3 PRs.", "Chest volume is up 18% on last month."],
      trend: Array.from({ length: 6 }, (_, i) => { const d = new Date(Number(month.slice(0, 4)), Number(month.slice(5)) - 1 - (5 - i), 1); return { month: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`, sessions: 8 + i, sets: 100 + i * 8, volumeKg: 40000 + i * 3000, durationMs: (9 + i) * 3_600_000 }; }),
      trainingDays: ["02", "04", "06", "09", "11", "13", "16", "18", "20", "23", "25", "27"].map((d) => `${month}-${d}`),
      prevMuscleSets: [["chest", 22], ["lats", 26], ["quads", 18], ["front-delts", 12], ["biceps", 10], ["abs", 9]].map(([muscle, sets]) => ({ muscle: muscle as string, sets: sets as number })),
    }),
    "report.year": ({ year }) => ({
      year, sessions: 120, sets: 1500, volumeKg: 600000, hoursTrained: 110, prCount: 24, bestMonth: `${year}-10`,
      topExercises: db.exercises.slice(0, 5).map((e, i) => ({ exerciseId: e.id, name: e.name, sets: 160 - i * 22 })), streakWeeks: 7,
      regionSets: [["chest", 320], ["back", 300], ["legs", 280], ["shoulders", 180], ["arms", 150], ["core", 90]].map(([muscle, sets]) => ({ muscle: muscle as string, sets: sets as number })),
    }),
    "trainer.get": () => {
      const program = gapPrograms.find((p) => p.active) ?? null;
      const folder = program ? gapFolders.find((f) => f.id === program.folderId) ?? null : null;
      const rs = program ? live(db.routines).filter((r) => r.folderId === program.folderId) : [];
      const routines = rs.map((r) => ({ routineId: r.id, name: r.name, estMinutes: 55, lastAt: null, canProgress: true, exercises: db.rExercises.filter((x) => x.routineId === r.id).map((re, i) => ({ routineExerciseId: re.id, exerciseId: re.exerciseId, name: exOf(re.exerciseId).name, sets: 3, reps: "6-8", advance: i === 0, status: (i === 0 ? "progressing" : "maintaining") as "progressing" | "maintaining", nextWeightKg: [62.5, 62.5, 62.5], stepKg: 2.5 })) }));
      return { program, folder, schedule: [{ weekday: 1, routineId: rs[0]?.id ?? null, label: rs[0]?.name ?? "" }], next: rs[0] ? { routineId: rs[0].id, routineName: rs[0].name } : null, overload: [], alternatives: [], routines, report: program ? { totals: { workouts: 8, durationMs: 8 * 3_600_000, volumeKg: 41000, sets: 190 }, consistency: Array.from({ length: 8 }, (_, i) => ({ weekStart: clock() - (7 - i) * 7 * 86_400_000, sessions: i % 4 })), regionSets: [{ region: "chest", label: "Chest", sets: 12 }, { region: "back", label: "Back", sets: 14 }], exerciseFlags: db.exercises.slice(0, 3).map((e, i) => ({ exerciseId: e.id, name: e.name, status: (i === 0 ? "progressing" : "maintaining") as "progressing" | "maintaining" })) } : null };
    },
    "share.card": ({ kind }) => {
      const w = units().weight;
      const shown = (kg: number) => `${Math.round((w === "lb" ? kg * 2.20462262 : kg) * 10) / 10} ${w}`;
      if (kind === "records") return { kind, title: "Records", lines: ["Bench Press", "Squat", "Deadlift"].map((n, i) => `${n} · ${shown(100 + i * 20)}`), stats: [{ label: "Records", value: "12" }] };
      if (kind === "measures") {
        const m = [...db.measurements].reverse().find((x) => x.deletedAt == null && x.bodyweightKg != null);
        const on = m ? new Date(`${m.measuredOn}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "";
        return { kind, title: "Measures", lines: m ? [`Body weight ${shown(m.bodyweightKg!)} · ${on}`] : [], stats: m ? [{ label: "Body weight", value: shown(m.bodyweightKg!) }] : [] };
      }
      return { kind, title: "Push", lines: [], stats: [] };
    },

    "session.start": ({ id, title, startedAt }) => {
      const replay = db.sessions.find((x) => x.id === id);
      if (replay) return replay;
      refuseIfOpen("session.start");
      const t = startedAt ?? clock();
      checkStart("session.start", t);
      const s: Session = { id: id ?? nid("se"), ...base(clock()), title: title ?? null, startedAt: t, endedAt: null, conditionValues: null, notes: null, routineId: null, pausedMs: 0, shareSlug: null };
      db.sessions.push(s); write(["sessions"]); return s;
    },
    "session.startFromRoutine": ({ id, routineId }) => {
      const replay = db.sessions.find((x) => x.id === id);
      if (replay) return replay;
      const r = db.routines.find((x) => x.id === routineId);
      if (!r) fail("NOT_FOUND", "session.startFromRoutine", `routine ${routineId}`);
      refuseIfOpen("session.startFromRoutine");
      const t = clock();
      const s: Session = { id: id ?? nid("se"), ...base(t), title: r.name, startedAt: t, endedAt: null, conditionValues: null, notes: null, routineId, pausedMs: 0, shareSlug: null };
      db.sessions.push(s);
      for (const re of db.rExercises.filter((x) => x.routineId === routineId)) {
        const ts = db.rSets.filter((x) => x.routineExerciseId === re.id);
        db.blocks.push({ id: nid("sx"), ...base(t), sessionId: s.id, exerciseId: re.exerciseId, orderIndex: re.orderIndex, supersetGroup: re.supersetGroup, restSec: re.restSec, note: re.note, routineExerciseId: re.id, plannedRepsMin: ts[0]?.targetReps ?? null, plannedRepsMax: ts[0]?.targetRepsMax ?? null, plannedRirMin: 1, plannedRirMax: 2, plannedSets: ts.length, plannedLoadKg: ts[0]?.targetWeightKg ?? null, plannedFirstSetMax: false, plannedIsDeload: false, prescriptionRuleId: null, snapshotSource: "start" });
      }
      write(["sessions", "session_exercises"], 1 + db.rExercises.length); return s;
    },
    "session.update": ({ sessionId, patch }) => {
      const s = db.sessions.find((x) => x.id === sessionId); if (!s) fail("NOT_FOUND", "session.update", sessionId);
      const next = { ...patch };
      if (next.startedAt != null) {
        checkStart("session.update", next.startedAt);
        if (s.endedAt != null && next.endedAt === undefined) next.endedAt = next.startedAt + Math.max(0, s.endedAt - s.startedAt);
      }
      if (next.endedAt === null && s.endedAt != null) refuseIfOpen("session.update", s.id);
      if (next.endedAt != null) checkEnd("session.update", next.startedAt ?? s.startedAt, next.endedAt);
      Object.assign(s, next); touchRow(s); write(["sessions"]);
    },
    "session.end": ({ sessionId, endedAt }) => { const s = db.sessions.find((x) => x.id === sessionId); if (!s) fail("NOT_FOUND", "session.end", sessionId); s.endedAt = endOf("session.end", s, endedAt); touchRow(s); write(["sessions"]); },
    "session.finish": ({ sessionId, input }) => {
      const s = db.sessions.find((x) => x.id === sessionId);
      if (!s) fail("NOT_FOUND", "session.finish", sessionId);
      const ended = endOf("session.finish", s, input?.endedAt);
      if (input?.title !== undefined) s.title = input.title;
      if (input?.notes !== undefined) s.notes = input.notes;
      s.endedAt = ended; touchRow(s); write(["sessions"]);
      return summary(sessionId);
    },
    "session.delete": ({ sessionId }) => { const s = db.sessions.find((x) => x.id === sessionId); if (s) { s.deletedAt = clock(); write(["sessions", "session_exercises", "set_logs"]); } },
    "session.addExercise": ({ sessionId, exerciseId, id }) => {
      const n = live(db.blocks).filter((b) => b.sessionId === sessionId).length;
      const b: SessionExercise = { id: id ?? nid("sx"), ...base(clock()), sessionId, exerciseId, orderIndex: n, supersetGroup: null, restSec: null, note: null, routineExerciseId: null, plannedRepsMin: null, plannedRepsMax: null, plannedRirMin: null, plannedRirMax: null, plannedSets: null, plannedLoadKg: null, plannedFirstSetMax: null, plannedIsDeload: null, prescriptionRuleId: null, snapshotSource: null };
      db.blocks.push(b); write(["session_exercises"]); return b.id;
    },
    "session.updateBlock": ({ sessionExerciseId, patch }) => { const b = db.blocks.find((x) => x.id === sessionExerciseId); if (!b) fail("NOT_FOUND", "session.updateBlock", sessionExerciseId); Object.assign(b, patch); touchRow(b); write(["session_exercises"]); },
    "session.swapExercise": ({ sessionExerciseId, exerciseId, into }) => {
      const b = db.blocks.find((x) => x.id === sessionExerciseId && x.deletedAt == null); if (!b) fail("NOT_FOUND", "session.swapExercise", sessionExerciseId);
      const mine = live(db.sets).filter((s) => s.sessionExerciseId === b.id);
      if (!mine.length && into) { b.deletedAt = clock(); write(["session_exercises"]); return { sessionExerciseId: into, keptSets: 0, keptWarmups: 0 }; }
      if (!mine.length) { b.exerciseId = exerciseId; touchRow(b); write(["session_exercises"]); return { sessionExerciseId: b.id, keptSets: 0, keptWarmups: 0 }; }
      for (const x of db.blocks) if (x.sessionId === b.sessionId && x.orderIndex > b.orderIndex) x.orderIndex += 1;
      const n: SessionExercise = { ...b, ...base(clock()), id: nid("sx"), exerciseId, orderIndex: b.orderIndex + 1, note: null };
      db.blocks.push(n); write(["session_exercises"]);
      const count = (warm: boolean) => new Set(mine.filter((s) => (s.setType === "warmup") === warm).map((s) => s.setNo)).size;
      return { sessionExerciseId: n.id, keptSets: count(false), keptWarmups: count(true) };
    },
    "session.getBlock": ({ sessionExerciseId }) => { const b = db.blocks.find((x) => x.id === sessionExerciseId && x.deletedAt == null); return b ? { exerciseId: b.exerciseId } : null; },
    "session.reorderBlocks": ({ sessionId, ids }) => {
      const mine = live(db.blocks).filter((b) => b.sessionId === sessionId).sort((a, b) => a.orderIndex - b.orderIndex);
      const bad = ids.find((i: string) => !mine.some((b) => b.id === i));
      if (bad) fail("INVALID_ARGS", "session.reorderBlocks", `block ${bad} is not in session ${sessionId}`);
      const order = [...new Set(ids), ...mine.map((b) => b.id).filter((i: string) => !ids.includes(i))];
      order.forEach((id, n) => { const b = mine.find((x) => x.id === id)!; if (b.orderIndex !== n) { b.orderIndex = n; b.updatedAt = clock(); } });
      write(["session_exercises"]);
    },
    "warmup.plan": ({ workingWeightKg, role = "first_heavy", equipment, method }) => {
      if (!(workingWeightKg > 0) || role === "isolation") return [];
      const m = role === "later_main" ? [{ pct: 0.65, reps: 4 }] : method ?? [{ pct: 0.4, reps: 6 }, { pct: 0.8, reps: 3 }];
      const step = equipment === "dumbbell" ? 2 : 2.5;
      return m.map((x: { pct: number; reps: number }) => ({ weightKg: Math.max(step, Math.round((workingWeightKg * x.pct) / step) * step), reps: x.reps }));
    },
    "voice.parse": ({ text, defaultUnit }) => {
      const mt = /^(.*?)\s+(\d+(?:\.\d+)?)\s*(kg|kgs|kilos?|lbs?|pounds?)?\s*(?:for|x|times)?\s*(\d+)?\s*(?:reps?)?\s*$/i.exec(text.trim());
      if (!mt || !mt[1].trim()) return null;
      const u = mt[3]?.toLowerCase();
      return { name: mt[1].trim(), weightDisplay: Number(mt[2]), unit: u ? (u.startsWith("k") ? "kg" : "lb") : defaultUnit, unitExplicit: !!u, reps: mt[4] ? Number(mt[4]) : null };
    },
    "session.deleteBlock": ({ sessionExerciseId }) => { const b = db.blocks.find((x) => x.id === sessionExerciseId); if (b) { b.deletedAt = clock(); db.sets.filter((s) => s.sessionExerciseId === b.id).forEach((s) => (s.deletedAt = clock())); write(["session_exercises", "set_logs"]); } },
    "set.log": ({ sessionExerciseId, set, id, setNo }) => {
      const b = db.blocks.find((x) => x.id === sessionExerciseId && x.deletedAt == null);
      if (!b) fail("PARENT_MISSING", "set.log", `block ${sessionExerciseId}`);
      let row = db.sets.find((s) => s.id === id);
      if (!row) {
        row = mkSet(b.id, setNo, set.weightKg ?? 0, set.reps ?? 0, clock(), { id, weightKg: set.weightKg, reps: set.reps, rir: set.rir ?? null, rirMin: set.rirMin ?? set.rir ?? null, rirMax: set.rirMax ?? set.rir ?? null, setType: (set.setType ?? "normal") as SetType, side: set.side ?? null, restSec: set.restSec ?? null, durationSec: set.durationSec ?? null, distanceM: set.distanceM ?? null, note: set.note ?? null, rpe: set.rpe ?? null });
        db.sets.push(row);
      }
      write(["set_logs"]);
      const view = blockView(b);
      const prior = view.pr.bestE1rmKg ?? 0;
      const hit = row.weightKg != null && row.reps != null && e1rm(row.weightKg, row.reps) > prior && prior > 0;
      const pr: PrHit[] = hit ? [{ kind: "e1rm", label: "e1RM PR", valueKg: e1rm(row.weightKg!, row.reps!), previous: prior }] : [];
      const done = view.sets.length;
      const total = b.plannedSets;
      return { set: logged(row), block: view, pr, next: total != null && done >= total ? { kind: "block", blockIndex: b.orderIndex + 1 } : { kind: "same", blockIndex: b.orderIndex } };
    },
    "set.update": ({ setId, patch }) => { const s = db.sets.find((x) => x.id === setId); if (!s) fail("NOT_FOUND", "set.update", setId); Object.assign(s, patch); touchRow(s); write(["set_logs"]); },
    "set.delete": ({ setId }) => { const s = db.sets.find((x) => x.id === setId); if (s) { s.deletedAt = clock(); write(["set_logs"]); } },
    "set.restore": ({ setId }) => { const s = db.sets.find((x) => x.id === setId); if (s) { s.deletedAt = null; write(["set_logs"]); } },
    "import.sessions": ({ sessions }) => ({ sessionsImported: sessions.length, sessionsSkipped: 0, exercisesCreated: 0, setsImported: 0 }),
    "condition.applySleep": () => 0,

    "exercise.list": ({ filter }) => {
      const q = filter?.query?.toLowerCase();
      return live(db.exercises).filter((e) => (!q || e.name.toLowerCase().includes(q)) && (!filter?.customOnly || e.isCustom) && (!filter?.favoritesOnly || db.favorites.has(e.id)))
        .map((e) => ({ ...lite(e), equipment: e.equipment, mechanic: e.mechanic, tier: null, lastPerformedAt: finished().find((s) => live(db.blocks).some((b) => b.sessionId === s.id && b.exerciseId === e.id))?.startedAt ?? null, recentRank: null })).slice(0, filter?.limit ?? 500);
    },
    "exercise.get": ({ id }) => db.exercises.find((e) => e.id === id) ?? null,
    "exercise.detail": ({ id }): ExerciseDetailView | null => {
      const e = db.exercises.find((x) => x.id === id);
      if (!e) return null;
      const blocks = live(db.blocks).filter((b) => b.exerciseId === id);
      const history = blocks.map((b) => ({ s: db.sessions.find((x) => x.id === b.sessionId)!, sets: setsOf(b.id).map(logged) })).filter((x) => x.s.endedAt != null).sort((a, b) => b.s.startedAt - a.s.startedAt).map((x) => ({ sessionId: x.s.id, startedAt: x.s.startedAt, sets: x.sets }));
      return { exercise: e, lite: lite(e), machine: null, prefs: { weightUnit: db.units.get(id) ?? null, generatorExcluded: false, favorite: db.favorites.has(id) }, hasLoggedSets: blocks.some((b) => setsOf(b.id).length > 0), history, e1rmSeries: history.map((h) => ({ t: h.startedAt, kg: Math.max(...h.sets.map((s) => e1rm(s.weightKg ?? 0, s.reps ?? 0))) })).reverse(), volumeSeries: [], records: [], similar: [] };
    },
    "exercise.create": ({ input }) => { const e = { ...ex(input.name, []), ...input, id: input.id ?? nid("ex"), isCustom: true, ownerId: userId, ...base(clock()) } as Exercise; db.exercises.push(e); write(["exercises"]); return e; },
    "exercise.update": ({ id, patch }) => { const e = db.exercises.find((x) => x.id === id); if (!e) fail("NOT_FOUND", "exercise.update", id); if (!e.isCustom) fail("READONLY_ROW", "exercise.update", "Seed exercise is read-only; use exercise.fork."); Object.assign(e, patch); touchRow(e); write(["exercises"]); },
    "exercise.fork": ({ id, patch }) => { const e = exOf(id); const c: Exercise = { ...e, ...patch, id: nid("ex"), isCustom: true, ownerId: userId, ...base(clock()) }; db.exercises.push(c); write(["exercises"]); return c; },
    "exercise.delete": ({ id }) => { const e = db.exercises.find((x) => x.id === id); if (e) { e.deletedAt = clock(); write(["exercises"]); } },
    "exercise.recentIds": () => [...new Set(live(db.blocks).sort((a, b) => b.createdAt - a.createdAt).map((b) => b.exerciseId))],
    "exercise.ghost": ({ exerciseId, excludeSessionExerciseId }) => ghost(exerciseId, excludeSessionExerciseId),
    "exercise.lastNote": () => null,
    "exercise.favorites": () => [...db.favorites].map((exerciseId) => ({ id: `fav-${exerciseId}`, ...base(0), exerciseId, favorite: true })),
    "exercise.setFavorite": ({ exerciseId, favorite }) => { favorite ? db.favorites.add(exerciseId) : db.favorites.delete(exerciseId); write(["exercise_favorites"]); },
    "exercise.prefs": () => [],
    "exercise.setUnit": ({ exerciseId, unit }) => { db.units.set(exerciseId, unit); write(["exercise_prefs"]); },
    "exercise.setExcluded": () => { write(["exercise_prefs"]); },
    "machine.list": () => live(db.machines),
    "machine.catalogSearch": ({ query }) => [{ id: "cat-1", brand: "Hammer Strength", model: `${query || "Chest Press"}`, category: "chest" }],
    "machine.catalogCategories": () => ["chest", "back", "legs", "shoulders", "arms"],
    "machine.create": ({ input }) => { const m: Machine = { id: input.id ?? nid("mc"), ...base(clock()), name: input.name, brand: input.brand ?? null, catalogKey: input.catalogKey ?? null, settings: input.settings ?? null, notes: input.notes ?? null, photoPath: null }; db.machines.push(m); write(["machines"]); return m; },
    "machine.update": ({ id, patch }) => { const m = db.machines.find((x) => x.id === id); if (m) { Object.assign(m, patch); touchRow(m); write(["machines"]); } },
    "machine.delete": ({ id }) => { const m = db.machines.find((x) => x.id === id); if (m) { m.deletedAt = clock(); write(["machines", "exercises"]); } },
    "metric.list": () => live(db.metrics),
    "metric.create": ({ input }) => { const m: Metric = { id: nid("mt"), ...base(clock()), ownerId: userId, name: input.name, type: input.type, scope: input.scope, unit: input.unit ?? null, exerciseIds: null }; db.metrics.push(m); write(["metrics"]); return m; },
    "metric.setExercises": ({ metricId, exerciseIds }) => { const m = db.metrics.find((x) => x.id === metricId); if (m) { m.exerciseIds = exerciseIds; write(["metrics"]); } },
    "metric.delete": ({ id }) => { const m = db.metrics.find((x) => x.id === id); if (m) { m.deletedAt = clock(); write(["metrics"]); } },
    "condition.list": () => [...db.tracked].map(([metricId, tracked], i) => ({ id: `tc-${metricId}`, ...base(0), metricId, tracked, position: i })),
    "condition.setTracked": ({ metricId, tracked }) => { db.tracked.set(metricId, tracked); write(["tracked_conditions"]); },

    "coach.record": ({ input, id }) => { write(["coach_events"]); return { id: id ?? nid("ce"), ...base(clock()), suggestionId: input.suggestionId, ruleId: input.ruleId, exerciseId: input.exerciseId ?? null, sessionId: input.sessionId ?? null, state: input.state, scope: input.scope ?? null, payload: input.payload ?? null }; },
    "coach.events": () => [],
    "prefs.get": () => db.prefs,
    "prefs.update": ({ patch }) => { Object.assign(db.prefs, patch); touchRow(db.prefs); write(["user_prefs"]); },

    "routine.folders": () => [...gapFolders].sort((a, b) => a.position - b.position),
    "routine.createFolder": ({ name }) => { const f = { id: nid("rf"), ...base(clock()), name, position: gapFolders.length }; gapFolders.push(f); write(["routine_folders"]); return f; },
    "routine.renameFolder": ({ id, name }) => { const f = gapFolders.find((x) => x.id === id); if (f) f.name = name; write(["routine_folders"]); },
    "routine.reorderFolders": ({ ids }) => { (ids as Id[]).forEach((id: Id, i: number) => { const f = gapFolders.find((x) => x.id === id); if (f) f.position = i; }); write(["routine_folders"]); },
    "routine.deleteFolder": ({ id }) => { gapFolders = gapFolders.filter((x) => x.id !== id); write(["routine_folders", "routines"]); },
    "routine.list": () => [...live(db.routines)].sort((a, b) => a.position - b.position).map((r) => { const res = db.rExercises.filter((x) => x.routineId === r.id); return { routine: r, exerciseCount: res.length, setCount: db.rSets.filter((s) => res.some((x) => x.id === s.routineExerciseId)).length, exerciseNames: res.map((x) => exOf(x.exerciseId).name), lastPerformedAt: finished().find((s) => s.routineId === r.id)?.startedAt ?? null }; }),
    "routine.detail": ({ routineId }): RoutineDetail | null => {
      const r = db.routines.find((x) => x.id === routineId);
      return r ? { routine: r, exercises: db.rExercises.filter((x) => x.routineId === routineId).sort((a, b) => a.orderIndex - b.orderIndex).map((re) => ({ ...re, exerciseName: exOf(re.exerciseId).name, sets: db.rSets.filter((s) => s.routineExerciseId === re.id) })) } : null;
    },
    "routine.create": ({ input }) => {
      const r: Routine = { id: nid("rt"), ...base(clock()), name: input.name, folderId: input.folderId ?? null, position: db.routines.length, description: input.description ?? null };
      db.routines.push(r);
      for (const e of input.exercises) {
        const re: RoutineExercise = { id: nid("re"), ...base(clock()), routineId: r.id, exerciseId: e.exerciseId, orderIndex: e.orderIndex, supersetGroup: e.supersetGroup ?? null, restSec: e.restSec ?? null, note: e.note ?? null, repClass: null };
        db.rExercises.push(re);
        for (const s of e.sets) db.rSets.push({ id: nid("rs"), ...base(clock()), routineExerciseId: re.id, setNo: s.setNo, setType: s.setType ?? "normal", targetWeightKg: s.targetWeightKg ?? null, targetReps: s.targetReps ?? null, targetRepsMax: s.targetRepsMax ?? null, targetDurationSec: s.targetDurationSec ?? null, targetDistanceM: s.targetDistanceM ?? null, targetRirMin: s.targetRirMin ?? null, targetRirMax: s.targetRirMax ?? null, laterality: s.laterality ?? null });
      }
      write(["routines", "routine_exercises", "routine_sets"]); return r;
    },
    "routine.update": noop,
    "routine.move": ({ routineId, folderId }) => { const r = db.routines.find((x) => x.id === routineId); if (r) r.folderId = folderId; write(["routines"]); },
    "routine.reorder": ({ ids }) => { (ids as Id[]).forEach((id: Id, i: number) => { const r = db.routines.find((x) => x.id === id); if (r) r.position = i; }); write(["routines"]); },
    "routine.duplicate": ({ routineId, name }) => { const r = db.routines.find((x) => x.id === routineId)!; const c = { ...r, id: nid("rt"), name: name ?? `${r.name} (copy)` }; db.routines.push(c); write(["routines"]); return c; },
    "routine.delete": ({ routineId }) => { const r = db.routines.find((x) => x.id === routineId); if (r) { r.deletedAt = clock(); write(["routines"]); } },
    "routine.updateValues": () => { write(["routine_sets"]); },
    "program.list": () => gapPrograms, "program.active": () => gapPrograms.find((p) => p.active) ?? null,
    "program.create": ({ source, folderId, config, libraryKey }) => { gapPrograms.forEach((p) => { p.active = false; }); const p = { id: nid("pg"), ...base(clock()), source, libraryKey: libraryKey ?? null, config: config ?? null, folderId, active: true }; gapPrograms.push(p); write(["programs"]); return p; },
    "program.setActive": noop,
    "program.updateConfig": ({ programId, config }) => { const p = gapPrograms.find((x) => x.id === programId); if (p) p.config = config; write(["programs"]); },
    "program.delete": ({ programId }) => { gapPrograms = gapPrograms.filter((x) => x.id !== programId); write(["programs"]); },
    ...gapPlanHandlers(),

    "measure.list": () => live(db.measurements),
    "measure.upsert": ({ measuredOn, patch }) => {
      let m = db.measurements.find((x) => x.measuredOn === measuredOn && x.deletedAt == null);
      if (!m) { m = { ...db.measurements[0]!, id: nid("ms"), ...base(clock()), measuredOn, photoPath: null, bodyweightKg: null, waistCm: null }; db.measurements.push(m); }
      Object.assign(m, patch); touchRow(m); write(["measurements"]); return m;
    },
    "measure.delete": ({ id }) => { const m = db.measurements.find((x) => x.id === id); if (m) { m.deletedAt = clock(); write(["measurements"]); } },
    "measure.latestBodyweight": () => bwSeries().slice(-1)[0]?.v ?? null,

    "media.url": () => null, "media.sessionList": () => [], "media.recent": () => [], "media.deleteSession": noop, "media.reorderSession": noop, "media.clear": noop,
    "export.all": () => ({ schemaVersion: 1, exportedAt: clock(), exercises: db.exercises, machines: db.machines, metrics: db.metrics, sessions: db.sessions, sessionExercises: db.blocks, setLogs: db.sets }),
    "token.list": () => [],

    "media.put": () => ({ path: null, queued: false }),
    "media.fetch": () => ({ cached: false }),
    "media.putSessionPhoto": ({ sessionId, position }) => ({ id: nid("md"), ...base(clock()), sessionId, path: "fake", position, mediaType: "photo" as const }),
    "token.create": ({ name }) => ({ token: "frog_fake_token", row: { id: nid("tk"), createdAt: clock(), lastUsedAt: null, revokedAt: null, name } }),
    "token.revoke": noop,
    "exercise.publish": ({ id }) => exOf(id),
    "account.delete": () => { userId = null; db = seed(); emit(["*"], "wipe"); return { deleted: true }; },
  };

  const asyncSet = new Set<string>(ASYNC_METHODS);
  const dispatch = (method: string, args: unknown): unknown => {
    if (!booted) fail("NOT_BOOTED", method, "boot() was not called.");
    const h = H[method as MethodName];
    if (!h) fail("UNKNOWN_METHOD", method, `No such engine method: ${method}`);
    return h(args ?? {});
  };

  return {
    boot(_args: BootArgs): BootInfo {
      booted = true;
      return { userId, hasLocalData: userId != null, snapshotDone: userId != null, schemaVersion: 1, seedVersion: "fake", pendingOps: pending, warmupMs: 1 };
    },
    call(method, args) {
      if (asyncSet.has(method)) fail("INVALID_ARGS", method, "Use callAsync for this method.");
      return dispatch(method, args) as never;
    },
    async callAsync(method, args) {
      if (!asyncSet.has(method)) fail("INVALID_ARGS", method, "Use call for this method.");
      return dispatch(method, args) as never;
    },
    async syncRun(_jwt) { pending = 0; const s = status("idle"); syncSubs.forEach((f) => f(s)); return s; },
    subscribe(cb) { subs.add(cb); return () => subs.delete(cb); },
    subscribeSync(cb) { syncSubs.add(cb); return () => syncSubs.delete(cb); },
  };
}

// type-level proof the helper generics line up
export type _FakeArgs = ArgsOf<"set.log">;
export type _FakeRes = ResultOf<"today.get">;
