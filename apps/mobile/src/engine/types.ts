/**
 * Frog engine API (frozen at S1 after root review). Contract text: crates/frog-core/API.md.
 *
 * Wire: one synchronous JSON entry `rawCall(method, json) -> envelope JSON`, plus
 * `rawCallAsync` for the online-only methods and `syncRun`. Screens use the typed
 * `Engine` wrapper (WP5 `src/engine/index.ts`; `fake.ts` implements the same interface),
 * never the Swift bridge. Ids are uuid strings, times are ms epoch, weights are kg,
 * distances are meters, local dates are `YYYY-MM-DD`. `undefined`/missing === `null`.
 */

export type Id = string;
export type Ms = number;
export type LocalDate = string;
export type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
export type JsonObject = { [k: string]: Json };

// ───────────────────────────── errors ─────────────────────────────
export type EngineErrorCode =
  | "NOT_BOOTED" // call before boot()
  | "NO_USER" // write/read of user data with no signed-in user (sync_meta.userId empty)
  | "USER_MISMATCH" // B1: JWT sub != sync_meta.userId; nothing was sent
  | "AUTH_REQUIRED" // server 401 / token expired; JS must supply a fresh jwt
  | "UNKNOWN_METHOD"
  | "INVALID_ARGS"
  | "NOT_FOUND"
  | "PARENT_MISSING" // FK parent absent locally
  | "UNIQUE_CONFLICT"
  | "READONLY_ROW" // seed/published exercise edit etc. (use exercise.fork)
  | "TYPE_LOCKED" // exerciseType change after sets exist
  | "SESSION_OPEN" // another workout is open; detail.openSessionId is the one to continue
  | "END_REQUIRED" // finishing a workout logged for an earlier day: pass endedAt
  | "OFFLINE_ONLY" // online-only op attempted while offline
  | "NETWORK" // transport failure
  | "SERVER_REJECTED" // server returned a final rejection
  | "DB_ERROR"
  | "MIGRATION_FAILED"
  | "INTERNAL";

export type EngineError = {
  code: EngineErrorCode;
  /** method name that failed, e.g. "set.log". */
  op: string;
  message: string;
  /** transient: retry later; invalid: fix input/config; human: user must act; unknown: outcome unknown, inspect before retry. */
  kind: "transient" | "invalid" | "human" | "unknown";
  /** true when repeating the identical call cannot duplicate or corrupt data. */
  retrySafe: boolean;
  /** Non-secret identifiers (rowId, opId, table). */
  detail?: JsonObject;
  /** Original cause chain, redacted. */
  cause?: string;
  /** Source location in Rust, e.g. "store/set.rs:88". */
  source?: string;
  /** Exact next step for an agent or the user. */
  next?: string;
};

export type Envelope<T> = { ok: true; value: T } | { ok: false; error: EngineError };

// ───────────────────────────── boot / auth / sync ─────────────────────────────
export type BootArgs = {
  /** App Group container dir that holds frog.sqlite. */
  dbDir: string;
  /** IANA zone, e.g. "Europe/London". Re-sent on every boot (DST changes). */
  timeZone: string;
  /** 0 = Sunday ... 6 = Saturday (domain FIRST_WEEKDAY). */
  firstWeekday: number;
};

/** B2: returned synchronously by boot(); render tabs immediately when userId != null. */
export type BootInfo = {
  /** Signed-in owner recorded in sync_meta, or null (first launch / after wipe). */
  userId: string | null;
  /** Local data is usable now (snapshot finished, or first-page priority data landed). */
  hasLocalData: boolean;
  snapshotDone: boolean;
  schemaVersion: number;
  seedVersion: string;
  pendingOps: number;
  /** Cold-open timing for perf checks (C-P1). */
  warmupMs: number;
};

export type AuthCheck = {
  /** true when `sub` differs from the stored owner (a wipe is required). */
  mismatch: boolean;
  storedUserId: string | null;
  /** unsent ops that a wipe would destroy; show the warning when > 0. */
  unpushedOps: number;
};

export type SyncState = "idle" | "syncing" | "snapshot" | "offline" | "auth_required" | "error" | "signed_out";

export type SyncStatus = {
  state: SyncState;
  pendingOps: number;
  /** ops that failed 5x (PARENT_MISSING etc.) and need attention. */
  deadOps: number;
  lastPushAt: Ms | null;
  lastPullAt: Ms | null;
  /** First-launch snapshot progress; `done` true afterwards. */
  snapshot: { done: boolean; progress: number; label: string };
  lastError: EngineError | null;
};

export type DeadOp = {
  opId: string;
  table: string;
  rowId: Id;
  kind: "put" | "patch" | "delete";
  attempts: number;
  lastError: string;
  ts: Ms;
};

export type ChangeEvent = {
  /** monotonically increasing; hooks may drop stale events. */
  seq: number;
  /** tables touched (logical names, e.g. "set_logs"). Hooks refetch the views that depend on them. */
  tables: string[];
  source: "local" | "sync" | "widget" | "wipe";
};

// ───────────────────────────── rows ─────────────────────────────
export type RowBase = { id: Id; createdAt: Ms; updatedAt: Ms; deletedAt: Ms | null };
export type Laterality = "bilateral" | "unilateral";
export type SetSide = "left" | "right";
export type SetType = "normal" | "warmup" | "failure" | "drop";
export type WeightUnit = "kg" | "lb";

export type MuscleTarget = { muscle: string; role: "primary" | "secondary"; weight?: number; tier?: "S" | "A" | "B" | "C" | null };

export type Exercise = RowBase & {
  ownerId: string | null;
  createdBy: string | null;
  name: string;
  tags: string[] | null;
  isCustom: boolean;
  machineId: Id | null;
  jointActions: string[] | null;
  muscleTargets: MuscleTarget[] | null;
  imageUrl: string | null;
  exerciseType: string; // weight_reps | bodyweight_reps | duration | distance ...
  equipment: string | null;
  instructions: string[] | null;
  imageUrls: string[] | null;
  mechanic: string | null;
  movementPattern: string | null;
  laterality: string | null;
  defaultRepsMin: number | null;
  defaultRepsMax: number | null;
  defaultRestSec: number | null;
  notes: string | null;
  aliases: string[] | null;
  mediaPath: string | null;
  mediaType: "image" | "video" | null;
};

export type MachineSetting = { label: string; value: number | null; photoPath?: string | null };
export type Machine = RowBase & {
  name: string;
  brand: string | null;
  catalogKey: string | null;
  settings: MachineSetting[] | null;
  notes: string | null;
  photoPath: string | null;
};
export type MachineCatalogEntry = { id: string; brand: string; model: string; category: string };

export type Metric = RowBase & {
  ownerId: string | null;
  name: string;
  type: "number" | "scale" | "text" | "checkbox";
  scope: "set" | "session";
  unit: string | null;
  exerciseIds: Id[] | null;
};
export type TrackedCondition = RowBase & { metricId: Id; tracked: boolean; position: number | null };
export type ExerciseFavorite = RowBase & { exerciseId: Id; favorite: boolean };
export type ExercisePref = RowBase & { exerciseId: Id; weightUnit: WeightUnit | null; generatorExcluded: boolean };

export type Session = RowBase & {
  title: string | null;
  startedAt: Ms;
  endedAt: Ms | null;
  conditionValues: Record<string, Json> | null;
  notes: string | null;
  routineId: Id | null;
  pausedMs: number;
  shareSlug: string | null;
};

export type TargetSnapshotFields = {
  plannedRepsMin: number | null;
  plannedRepsMax: number | null;
  plannedRirMin: number | null;
  plannedRirMax: number | null;
  plannedSets: number | null;
  plannedLoadKg: number | null;
  plannedFirstSetMax: boolean | null;
  plannedIsDeload: boolean | null;
  prescriptionRuleId: string | null;
  snapshotSource: "start" | "backfill" | null;
};

export type SessionExercise = RowBase &
  TargetSnapshotFields & {
    sessionId: Id;
    exerciseId: Id;
    orderIndex: number;
    supersetGroup: number | null;
    restSec: number | null;
    note: string | null;
    routineExerciseId: Id | null;
  };

export type SetLog = RowBase & {
  sessionExerciseId: Id;
  setNo: number;
  setType: SetType;
  weightKg: number | null;
  reps: number | null;
  durationSec: number | null;
  distanceM: number | null;
  rir: number | null;
  rirMin: number | null;
  rirMax: number | null;
  rpe: number | null;
  note: string | null;
  restSec: number | null;
  metricValues: Record<string, Json> | null;
  completed: boolean;
  side: SetSide | null;
  plannedRirMin: number | null;
  plannedRirMax: number | null;
};

export type RoutineFolder = RowBase & { name: string; position: number };
export type Routine = RowBase & { name: string; folderId: Id | null; position: number; description: string | null };
export type RoutineExercise = RowBase & {
  routineId: Id;
  exerciseId: Id;
  orderIndex: number;
  supersetGroup: number | null;
  restSec: number | null;
  note: string | null;
  repClass: string | null;
};
export type RoutineSet = RowBase & {
  routineExerciseId: Id;
  setNo: number;
  setType: SetType;
  targetWeightKg: number | null;
  targetReps: number | null;
  targetRepsMax: number | null;
  targetDurationSec: number | null;
  targetDistanceM: number | null;
  targetRirMin: number | null;
  targetRirMax: number | null;
  laterality: Laterality | null;
};
export type Program = RowBase & {
  source: "generated" | "library";
  libraryKey: string | null;
  config: Record<string, Json> | null;
  folderId: Id | null;
  active: boolean;
};
export type Measurement = RowBase & { measuredOn: LocalDate; photoPath: string | null } & Record<MeasurementField, number | null>;
export type MeasurementField =
  | "bodyweightKg" | "bodyfatPct" | "neckCm" | "shouldersCm" | "chestCm" | "waistCm" | "abdomenCm" | "hipsCm"
  | "bicepLCm" | "bicepRCm" | "forearmLCm" | "forearmRCm" | "thighLCm" | "thighRCm" | "calfLCm" | "calfRCm";
export type MeasurementPatch = Partial<Record<MeasurementField, number | null>>;

export type PlateConfig = { barKg: number; platesKg: number[]; barLb: number; platesLb: number[]; dumbbellStepKg?: number };
export type Goal = "build" | "cut" | "bulk" | "maintain";
export type TrainingStatus = "new" | "intermediate" | "experienced";
export type UserPrefs = RowBase & {
  includeWarmupsInStats: boolean;
  defaultRestSec: number | null;
  previousValuesScope: "any" | "routine";
  bodyDiagram: string;
  plateConfig: PlateConfig | null;
  displayName: string | null;
  bio: string | null;
  goal: Goal | null;
  trainingStatus: TrainingStatus | null;
  exerciseGrouping: "joint_action" | "region" | null;
  coachEnabled: boolean | null;
  coachRulesOff: string[] | null;
  showEvidenceLabels: boolean | null;
  hardSetRirMax: number | null;
  weightUnit: WeightUnit | null;
  distanceUnit: "km" | "mi" | null;
  measurementUnit: "cm" | "in" | null;
};
export type UserPrefsPatch = Partial<Omit<UserPrefs, keyof RowBase>>;

export type CoachEventState = "accepted" | "adjusted" | "dismissed" | "applied" | "undone";
export type CoachEvent = RowBase & {
  suggestionId: string;
  ruleId: string;
  exerciseId: Id | null;
  sessionId: Id | null;
  state: CoachEventState;
  scope: "once" | "exercise_4w" | "rule" | null;
  payload: Record<string, Json> | null;
};
export type NewCoachEvent = {
  suggestionId: string;
  ruleId: string;
  exerciseId?: Id | null;
  sessionId?: Id | null;
  state: CoachEventState;
  scope?: CoachEvent["scope"];
  payload?: Record<string, Json> | null;
};

export type SessionMedia = RowBase & { sessionId: Id; path: string; position: number; mediaType: "photo" };
export type ApiToken = { id: Id; createdAt: Ms; lastUsedAt: Ms | null; revokedAt: Ms | null; name: string };

// ───────────────────────────── inputs ─────────────────────────────
export type NewSetInput = {
  weightKg: number | null;
  reps: number | null;
  rir?: number | null;
  rirMin?: number | null;
  rirMax?: number | null;
  rpe?: number | null;
  note?: string | null;
  restSec?: number | null;
  metricValues?: Record<string, Json> | null;
  setType?: SetType;
  durationSec?: number | null;
  distanceM?: number | null;
  side?: SetSide | null;
  plannedRirMin?: number | null;
  plannedRirMax?: number | null;
};

export type NewExerciseInput = {
  id?: Id;
  name: string;
  jointActions?: string[] | null;
  muscleTargets?: MuscleTarget[] | null;
  machineId?: Id | null;
  exerciseType?: string;
  equipment?: string | null;
  instructions?: string[] | null;
  imageUrls?: string[] | null;
  mechanic?: string | null;
  movementPattern?: string | null;
  laterality?: string | null;
  defaultRepsMin?: number | null;
  defaultRepsMax?: number | null;
  defaultRestSec?: number | null;
  notes?: string | null;
  aliases?: string[] | null;
};
export type ExercisePatch = Partial<Omit<NewExerciseInput, "id"> & { tags: string[] | null }>;

export type NewMachineInput = {
  id?: Id;
  name: string;
  brand?: string | null;
  catalogKey?: string | null;
  settings?: MachineSetting[] | null;
  notes?: string | null;
};
export type MachinePatch = Partial<Omit<NewMachineInput, "id"> & { photoPath: string | null }>;
export type NewMetricInput = { name: string; type: Metric["type"]; scope: Metric["scope"]; unit?: string | null };

export type RoutineSetInput = {
  setNo: number;
  setType?: SetType;
  targetWeightKg?: number | null;
  targetReps?: number | null;
  targetRepsMax?: number | null;
  targetDurationSec?: number | null;
  targetDistanceM?: number | null;
  targetRirMin?: number | null;
  targetRirMax?: number | null;
  laterality?: Laterality | null;
};
export type RoutineExerciseInput = {
  exerciseId: Id;
  orderIndex: number;
  supersetGroup?: number | null;
  restSec?: number | null;
  note?: string | null;
  repClass?: string | null;
  sets: RoutineSetInput[];
};
export type NewRoutineInput = { name: string; folderId?: Id | null; description?: string | null; exercises: RoutineExerciseInput[] };

export type SessionPatch = Partial<{
  title: string | null;
  notes: string | null;
  startedAt: Ms;
  endedAt: Ms;
  pausedMs: number;
  conditionValues: Record<string, Json>;
}>;
export type BlockPatch = Partial<{ supersetGroup: number | null; restSec: number | null; note: string | null; exerciseId: Id;
  /** optional: planned targets (Copy workout seed). */
  plannedSets: number | null; plannedLoadKg: number | null; plannedRepsMin: number | null; plannedRepsMax: number | null }>;

export type ImportedSet = {
  weightKg: number | null; reps: number | null; durationSec?: number | null; distanceM?: number | null;
  rir?: number | null; rpe?: number | null; setType?: SetType; note?: string | null; side?: SetSide | null;
};
export type ImportedSession = {
  title: string | null; startedAt: Ms; endedAt: Ms | null; notes?: string | null;
  exercises: { name: string; note?: string | null; sets: ImportedSet[] }[];
};
export type ImportResult = { sessionsImported: number; sessionsSkipped: number; exercisesCreated: number; setsImported: number };

export type ExportBundle = {
  schemaVersion: number;
  exportedAt: Ms;
  exercises: Exercise[]; machines: Machine[]; metrics: Metric[]; sessions: Session[];
  sessionExercises: SessionExercise[]; setLogs: SetLog[];
  measurements?: Measurement[]; routineFolders?: RoutineFolder[]; routines?: Routine[];
  routineExercises?: RoutineExercise[]; routineSets?: RoutineSet[];
};

// ───────────────────────────── view models ─────────────────────────────
export type Units = { weight: WeightUnit; distance: "km" | "mi"; measurement: "cm" | "in" };

export type ExerciseLite = {
  id: Id; name: string; exerciseType: string; laterality: Laterality;
  muscleTargets: MuscleTarget[]; machineId: Id | null; isCustom: boolean; favorite: boolean;
  /** per-exercise unit override, else null. */
  weightUnit: WeightUnit | null;
  mediaPath: string | null;
};

export type LoggedSet = Pick<SetLog,
  "id" | "setNo" | "setType" | "weightKg" | "reps" | "durationSec" | "distanceM" | "rir" | "rirMin" | "rirMax" |
  "rpe" | "note" | "restSec" | "side" | "plannedRirMin" | "plannedRirMax" | "metricValues"> & { createdAt: Ms };

export type GhostSet = {
  weightKg: number | null; reps: number | null; durationSec?: number | null; distanceM?: number | null;
  rir?: number | null; otherSide?: Omit<GhostSet, "otherSide"> | null;
};

/** A planned (template) set for a block: from the routine's sets, or the start-time snapshot. */
export type PlannedSet = {
  setNo: number; setType: SetType; weightKg: number | null; repsMin: number | null; repsMax: number | null;
  rirMin: number | null; rirMax: number | null; durationSec: number | null; distanceM: number | null;
  laterality: Laterality | null;
};

/** What the entry panel shows for the next set (replaces web drafts/prefill logic). */
export type Prefill = {
  setNo: number; setType: SetType; side: SetSide | null;
  weightKg: number | null; reps: number | null; rir: number | null; durationSec: number | null; distanceM: number | null;
  /** where `rir` came from (RIR is never blank when any history exists); absent when rir is null. */
  rirSource?: "session" | "last" | "plan" | "history";
  /** where the numbers came from. */
  source: "last-set" | "plan" | "ghost" | "none";
  /** set-counter label parts, e.g. done=2 of=4. */
  done: number; of: number | null;
};

export type PrBaseline = {
  /** all-time best e1RM (kg) for this exercise before this session; null if none. */
  bestE1rmKg: number | null;
  bestWeightKg: number | null;
  /** best reps at each weight (kg) for rep-PR detection. */
  bestRepsAtWeight: { weightKg: number; reps: number }[];
};

export type PrHit = { kind: "e1rm" | "weight" | "reps" | "volume"; label: string; valueKg?: number; reps?: number; previous?: number | null };

export type SessionBlockView = {
  id: Id; orderIndex: number; supersetGroup: number | null; restSec: number | null; note: string | null;
  routineExerciseId: Id | null;
  exercise: ExerciseLite;
  machine: (Pick<Machine, "id" | "name" | "brand" | "settings" | "photoPath">) | null;
  snapshot: TargetSnapshotFields;
  planned: PlannedSet[];
  sets: LoggedSet[];
  ghost: GhostSet[];
  lastNote: string | null;
  prefill: Prefill;
  pr: PrBaseline;
  /** coach prescription one-liner for this block, if any. */
  prescription: string | null;
  /** plan drift nudge from last 2 sets (R11), if any. */
  nudge: string | null;
};

export type ConditionDef = { metricId: Id; name: string; type: Metric["type"]; unit: string | null; tracked: boolean };

export type SessionView = {
  session: Session;
  routine: { id: Id; name: string } | null;
  blocks: SessionBlockView[];
  units: Units;
  plateConfig: PlateConfig | null;
  conditions: ConditionDef[];
  setMetrics: Metric[];
  media: SessionMedia[];
  /** index of the block the dock should open on (resumeBlockIndex). */
  resumeBlockIndex: number;
  /** ms of work time: now - startedAt - pausedMs (engine clock; UI ticks locally). */
  workMs: number;
  /** warm-up default etc. */
  liveRecords: boolean;
  /** Open workout entered for an earlier day: `session.finish` / `session.end` need `endedAt`. Absent = false. */
  finishNeedsEndedAt?: boolean;
};

export type SetLogResult = {
  set: LoggedSet;
  block: SessionBlockView; // refreshed (sets, prefill, nudge)
  pr: PrHit[];
  /** after-log navigation: stay | next block index | finished-all. */
  next: { kind: "same" | "block" | "done"; blockIndex: number };
};

export type SpotlightView = {
  block: SessionBlockView;
  /** last N sessions' top sets for this exercise, newest first. */
  recent: { sessionId: Id; startedAt: Ms; topSet: GhostSet; setCount: number }[];
  e1rmTrend: { t: Ms; kg: number }[];
  records: { label: string; value: string; at: Ms }[];
};

export type PrescriptionRow = {
  exerciseId: Id; exerciseName: string; sets: number | null; reps: string | null; rir: string | null; loadKg: number | null; ruleId: string | null; isDeload: boolean;
};
export type CoachCard = { id: string; ruleId: string; title: string; body: string; exerciseId: Id | null; evidence: string | null };

export type TodayView = {
  date: LocalDate; now: Ms;
  units: Units;
  activeSession: { id: Id; title: string | null; startedAt: Ms; routineId: Id | null; setCount: number; blockCount: number } | null;
  suggestion: { routineId: Id; routineName: string; reason: string; rows: PrescriptionRow[]; estMinutes: number; restartGapDays: number | null } | null;
  routines: { id: Id; name: string; folderId: Id | null; lastPerformedAt: Ms | null; exerciseCount: number }[];
  readiness: ConditionDef[];
  coachCards: CoachCard[];
  weekMuscles: { muscle: string; label: string; sets: number }[];
  lastSession: { id: Id; title: string | null; startedAt: Ms } | null;
  streakWeeks: number;
  sessionCount: number;
};

export type HistoryRow = {
  id: Id; title: string | null; startedAt: Ms; endedAt: Ms | null; durationMs: number;
  exerciseNames: string[]; setCount: number; volumeKg: number; prCount: number; mediaCount: number;
};
export type HistoryPage = { rows: HistoryRow[]; nextCursor: string | null; total: number };

export type HistoryDetailView = {
  session: Session;
  routine: { id: Id; name: string } | null;
  blocks: Array<{ id: Id; restSec?: number | null; exercise: ExerciseLite; supersetGroup: number | null; note: string | null; sets: LoggedSet[]; prs: PrHit[]; bestE1rmKg: number | null }>;
  totals: { durationMs: number; setCount: number; volumeKg: number; prCount: number };
  conditions: Array<{ metricId: Id; name: string; unit: string | null; value: Json }>;
  media: SessionMedia[];
  /** vs-plan report when the session was started from a routine. */
  vsPlan: { exerciseName: string; plannedSets: number | null; doneSets: number; plannedLoadKg: number | null; topLoadKg: number | null }[] | null;
  units: Units;
};

export type CalendarMonth = {
  month: string; // YYYY-MM
  days: { date: LocalDate; sessionIds: Id[]; setCount: number; label: string | null }[];
};

export type ExerciseListItem = ExerciseLite & {
  equipment: string | null; mechanic: string | null; tier: string | null; lastPerformedAt: Ms | null; recentRank: number | null;
};
export type ExerciseListFilter = { query?: string; muscle?: string; equipment?: string; customOnly?: boolean; favoritesOnly?: boolean; limit?: number };

export type ExerciseDetailView = {
  exercise: Exercise;
  lite: ExerciseLite;
  machine: Machine | null;
  prefs: { weightUnit: WeightUnit | null; generatorExcluded: boolean; favorite: boolean };
  hasLoggedSets: boolean;
  history: { sessionId: Id; startedAt: Ms; sets: LoggedSet[] }[];
  e1rmSeries: { t: Ms; kg: number }[];
  volumeSeries: { t: Ms; kg: number }[];
  records: { label: string; value: string; at: Ms }[];
  similar: ExerciseLite[];
};

export type RoutineListItem = { routine: Routine; exerciseCount: number; setCount: number; exerciseNames: string[]; lastPerformedAt: Ms | null };
export type RoutineDetail = {
  routine: Routine;
  exercises: Array<RoutineExercise & { exerciseName: string; sets: RoutineSet[] }>;
};

export type ProgressSegment = "overview" | "strength" | "lab";
export type ProgressRange = "4w" | "12w" | "6m" | "1y" | "all" | "block";
export type SeriesPoint = { t: Ms; v: number };
export type ProgressView =
  | {
      segment: "overview"; range: ProgressRange;
      tiles: { id: string; label: string; value: string; delta: number | null; deltaLabel: string | null; series: SeriesPoint[] }[];
      muscleSets: { muscle: string; label: string; sets: number; target: [number, number] | null; band: "low" | "ok" | "high" }[];
      weeklyVolume: SeriesPoint[];
      bodyweight: SeriesPoint[];
      /** WP9 optional: share of working sets with RIR logged (Effort segment). */
      rirCoverage?: { coverage: number | null; n: number };
      /** optional: last-7-day sets not fully counted (no RIR counted as hard; exercises without a muscle map). */
      notCounted?: { noRirSets: number; unmapped: number };
    }
  | {
      segment: "strength"; range: ProgressRange;
      lifts: { exerciseId: Id; name: string; bestE1rmKg: number | null; deltaKg: number | null; stalled: boolean; series: SeriesPoint[];
        /** WP9 optional: last set's RIR per recent session, oldest to newest (null = not logged). */
        lastRirs?: (number | null)[];
        /** optional: confidence verdict for the evidence sheet. */
        verdict?: LiftVerdict }[];
    }
  | { segment: "lab"; range: ProgressRange; findings: Finding[]; teaser: string | null };

export type LiftVerdict = {
  kind: string; word: string; state: string | null; rough: boolean; n: number; deltaPct: number | null;
  scorePct: number | null; scoreLevel: "low" | "medium" | "high" | null; claim: string | null; note: string | null;
  sessionsLogged: number; noRirSets: number;
  scoreN?: number; scoreBasis?: string; scoreRaise?: string; scoreFormula?: string;
};

export type Finding = {
  id: string; kind: string; title: string; body: string;
  confidence: "low" | "medium" | "high"; evidenceLabel: string | null;
  exerciseId: Id | null; metricId: Id | null; sampleSize: number; detail: JsonObject;
};
export type FindingsView = { findings: Finding[]; recommendations: { id: string; text: string; findingId: string }[]; minSessions: number; sessionCount: number };

export type RecordRow = { exerciseId: Id; exerciseName: string; kind: "e1rm" | "weight" | "reps" | "volume" | "session-volume" | "session-reps" | "time" | "distance" | "pace"; valueKg: number | null; reps: number | null; at: Ms; sessionId: Id };
export type RecordsView = { records: RecordRow[]; recent: RecordRow[]; total: number };

export type MonthlyReport = { month: string; sessions: number; sets: number; volumeKg: number; prCount: number; topExercises: { exerciseId: Id; name: string; sets: number }[]; muscleSets: { muscle: string; sets: number }[]; narrative: string[];
  /** WP9 optional: local dates trained this month, and prior month's muscle sets for the split comparison. */
  trainingDays?: LocalDate[]; prevMuscleSets?: { muscle: string; sets: number }[];
  /** optional: trailing 6 months, oldest first, this month last (Monthly trend chart). */
  trend?: { month: string; sessions: number; sets: number; volumeKg: number; durationMs: number }[] };
export type YearReview = { year: number; sessions: number; sets: number; volumeKg: number; hoursTrained: number; prCount: number; bestMonth: string | null; topExercises: { exerciseId: Id; name: string; sets: number }[]; streakWeeks: number;
  /** WP9 optional: sets per coarse region (Top muscle regions slide). */
  regionSets?: { muscle: string; sets: number }[] };

export type StatsMuscle = { muscle: string; label: string; sets: number };
/** stats.get: Statistics screen. weekOffset 0 = this week, -1 = last week, ... */
export type StatsView = {
  consistency: { weekStart: Ms; sessions: number }[];
  weekOffset: number; weekStart: Ms; weekEnd: Ms;
  weekMuscles: StatsMuscle[]; last7: StatsMuscle[];
  distribution: { region: string; label: string; sets: number; prevSets: number }[];
  favorites: { exerciseId: Id; name: string; sessions: number }[];
  sessionCount: number;
};

export type TrainerView = {
  program: Program | null;
  folder: Folder | null;
  schedule: { weekday: number; routineId: Id | null; label: string }[];
  next: { routineId: Id; routineName: string } | null;
  overload: { exerciseId: Id; exerciseName: string; suggestion: string; ruleId: string }[];
  alternatives: ExerciseLite[];
  /** gap-plan optional: per-routine overload read model (program folder routines, program order). */
  routines?: TrainerRoutine[];
  /** web "Progress report": totals since the program started, 8-week consistency, sets/region over 7 days, per-exercise flags. */
  report?: TrainerReport | null;
};
export type TrainerReport = {
  totals: { workouts: number; durationMs: number; volumeKg: number; sets: number };
  consistency: { weekStart: Ms; sessions: number }[];
  regionSets: { region: string; label: string; sets: number }[];
  exerciseFlags: { exerciseId: Id; name: string; status: "progressing" | "maintaining" | "no_data" }[];
};
type Folder = RoutineFolder;


// ───────────── gap-plan additions (fm/frog-gap-plan): program builder, trainer apply, paste parser, meter rail ─────────────
export type BuilderSchedule = { kind: "interval"; everyDays: number } | { kind: "weekdays"; days: number[] };
export type BuilderGoal = "muscle" | "strength" | "general" | "maintain";
export type BuilderAnswers = { schedule: BuilderSchedule; goal: BuilderGoal; status: "new" | "intermediate" | "experienced"; equipment: string[]; minutes: number };
export type BuilderPhilosophy = { firstSet: "off" | "top" | "max"; repBias: "heavy" | "research"; grouping: "joint_action" | "region" };
export type SlotOverrideInput = { session?: string; slot: string; sets?: number; reps?: [number, number]; rir?: [number, number]; restSec?: [number, number]; exerciseId?: string; remove?: boolean };
export type ProgramPreviewArgs = { templateId?: string | null; answers: BuilderAnswers; philosophy?: BuilderPhilosophy | null; overrides?: SlotOverrideInput[]; everyWeeks?: number | null };
export type PreviewSlot = {
  slot: string; groupJoint: string; groupRegion: string; exerciseId: Id | null; exerciseName: string | null; why: string | null;
  sets: number; reps: [number, number]; rir: [number, number]; restSec: [number, number]; rules: string[];
};
export type PreviewFinding = { code: string; severity: "info" | "heads-up"; message: string; rule: string; muscle: string | null; session: string | null; slot: string | null; fix: { label: string; patch: SlotOverrideInput[] } | null };
export type ProgramPreview =
  | {
      kind: "template";
      template: { id: string; name: string; summary: string; short: string; goal: BuilderGoal; philosophy: BuilderPhilosophy; deloadEveryWeeks: number; fixed: { trainingWeeks: number; deloadWeek: number | null; retestWeek: boolean } | null };
      recommended: boolean;
      sessions: { id: string; name: string; slots: PreviewSlot[] }[];
      weekly: { muscle: string; label: string; direct: number; indirect: number; total: number }[];
      perSession: { id: string; name: string; totalSets: number; topMuscle: string | null; topSets: number }[];
      minutes: { session: string; min: number; max: number }[];
      findings: PreviewFinding[];
      unresolved: { session: string; slot: string }[];
      /** fitToMinutes patch when the program runs over `answers.minutes`, else []. */
      fitPatch: SlotOverrideInput[];
      sessionsPerWeek: number;
    }
  | { kind: "legacy"; sessionsPerWeek: number };
export type ProgramBuildArgs = ProgramPreviewArgs & { regenerateProgramId?: Id | null };
export type ProgramBuildResult = { program: Program; folderId: Id; routineIds: Id[] };
export type SwapOption = { exerciseId: Id; name: string; equipment: string | null; sameRegion: boolean; sharedActions: string[] };
export type PasteLine = { rawName: string; sets: number; reps: number | null; repsMax: number | null; match: { exerciseId: Id; name: string } | null };
export type PasteParse = { name: string | null; lines: PasteLine[]; unparsed: string[]; overflow: number };
export type TrainerExercise = { routineExerciseId: Id; exerciseId: Id; name: string; sets: number; reps: string; advance: boolean; status: "progressing" | "maintaining" | "no_data"; nextWeightKg: (number | null)[]; stepKg: number };
export type TrainerRoutine = { routineId: Id; name: string; exercises: TrainerExercise[]; canProgress: boolean; estMinutes: number; lastAt: Ms | null };
export type RoutineMeter = { rows: { muscle: string; label: string; total: number; direct: number }[]; inBand: number; headsUps: { message: string; rule: string }[] };

export type PostSaveSummary = {
  sessionId: Id; durationMs: number; setCount: number; volumeKg: number; prs: Array<PrHit & { exerciseName: string }>;
  vsPlan: HistoryDetailView["vsPlan"]; routineUpdated: boolean;
};

export type ShareCard = { kind: "session" | "measures" | "records"; title: string; lines: string[]; stats: { label: string; value: string }[] };

export type SessionFinishInput = {
  title?: string | null; notes?: string | null; endedAt?: Ms;
  /** default true: also run routine.updateValues from performed sets. */
  updateRoutineValues?: boolean;
};

// ───────────────────────────── method map ─────────────────────────────
type M<A, R> = { args: A; result: R };
type Void = Record<string, never>;

/**
 * Every engine method. `call(method, args)` is synchronous and returns the typed result or throws EngineError.
 * Methods in ASYNC_METHODS go through `callAsync` (network involved).
 */
export interface EngineMethods {
  // meta / auth / sync
  "meta.version": M<Void, { engine: string; schema: number; seed: string }>;
  "auth.check": M<{ sub: string }, AuthCheck>;
  "auth.signIn": M<{ sub: string }, { userId: string; wiped: boolean }>;
  "auth.signOut": M<{ force?: boolean }, { wiped: boolean; droppedOps: number }>;
  "sync.status": M<Void, SyncStatus>;
  "sync.deadOps": M<Void, DeadOp[]>;
  "sync.retryDead": M<{ opId?: string }, { requeued: number }>;
  "sync.discardDead": M<{ opId?: string }, { discarded: number }>;

  // views
  "today.get": M<Void, TodayView>;
  "session.get": M<{ sessionId: Id }, SessionView | null>;
  "session.active": M<Void, Session | null>;
  "session.spotlight": M<{ sessionExerciseId: Id }, SpotlightView | null>;
  "session.summary": M<{ sessionId: Id }, PostSaveSummary | null>;
  "history.page": M<{ cursor?: string | null; limit?: number }, HistoryPage>;
  "history.detail": M<{ sessionId: Id }, HistoryDetailView | null>;
  "history.calendar": M<{ month: string }, CalendarMonth>;
  "progress.get": M<{ segment: ProgressSegment; range: ProgressRange }, ProgressView>;
  "findings.get": M<Void, FindingsView>;
  "records.get": M<{ limit?: number }, RecordsView>;
  "stats.get": M<{ weekOffset?: number }, StatsView>;
  "report.monthly": M<{ month: string }, MonthlyReport>;
  "report.year": M<{ year: number }, YearReview>;
  "trainer.get": M<Void, TrainerView>;
  "trainer.alternatives": M<{ routineExerciseId: Id }, SwapOption[]>;
  "trainer.applyProgression": M<{ routineId: Id }, { changed: number }>;
  "program.preview": M<ProgramPreviewArgs, ProgramPreview>;
  "program.build": M<ProgramBuildArgs, ProgramBuildResult>;
  "program.swapOptions": M<ProgramPreviewArgs & { session: string; slot: string }, SwapOption[]>;
  "routine.parse": M<{ text: string }, PasteParse>;
  "routine.meter": M<{ folderId: Id | null; routineId?: Id | null; draft: NewRoutineInput }, RoutineMeter | null>;
  "share.card": M<{ kind: ShareCard["kind"]; id?: Id }, ShareCard>;

  // sessions / sets
  /** Refused with SESSION_OPEN while another workout is open (same `id` replays succeed); a future `startedAt` is INVALID_ARGS. */
  "session.start": M<{ id?: Id; title?: string | null; startedAt?: Ms; conditionValues?: Record<string, Json> }, Session>;
  "session.startFromRoutine": M<{ id?: Id; routineId: Id; conditionValues?: Record<string, Json> }, Session>;
  "session.update": M<{ sessionId: Id; patch: SessionPatch }, void>;
  "session.end": M<{ sessionId: Id; endedAt?: Ms }, void>;
  "session.finish": M<{ sessionId: Id; input?: SessionFinishInput }, PostSaveSummary>;
  "session.delete": M<{ sessionId: Id }, void>;
  "session.addExercise": M<{ sessionId: Id; exerciseId: Id; id?: Id }, Id>;
  "session.updateBlock": M<{ sessionExerciseId: Id; patch: BlockPatch }, void>;
  /** Logged sets stay under the old lift; the new one then gets its own block right after it. */
  "session.swapExercise": M<{ sessionExerciseId: Id; exerciseId: Id; into?: Id }, { sessionExerciseId: Id; keptSets: number; keptWarmups: number }>;
  "session.reorderBlocks": M<{ sessionId: Id; ids: Id[] }, void>;
  "warmup.plan": M<{ workingWeightKg: number; role?: "first_heavy" | "later_main" | "isolation"; equipment?: string | null; method?: { pct: number; reps: number }[] | null }, { weightKg: number; reps: number }[]>;
  "voice.parse": M<{ text: string; defaultUnit: "kg" | "lb" }, { name: string; weightDisplay: number | null; unit: "kg" | "lb"; unitExplicit: boolean; reps: number | null } | null>;
  "session.getBlock": M<{ sessionExerciseId: Id }, { exerciseId: Id } | null>;
  "session.deleteBlock": M<{ sessionExerciseId: Id }, void>;
  "set.log": M<{ sessionExerciseId: Id; set: NewSetInput; id: Id; setNo: number }, SetLogResult>;
  "set.update": M<{ setId: Id; patch: Partial<NewSetInput> }, void>;
  "set.delete": M<{ setId: Id }, void>;
  /** Undo of set.delete: the same row comes back with every field. */
  "set.restore": M<{ setId: Id }, void>;
  "import.sessions": M<{ sessions: ImportedSession[] }, ImportResult>;
  "condition.applySleep": M<{ sleepHoursByDate: Record<LocalDate, number> }, number>;

  // exercises / machines / metrics
  "exercise.list": M<{ filter?: ExerciseListFilter }, ExerciseListItem[]>;
  "exercise.get": M<{ id: Id }, Exercise | null>;
  "exercise.detail": M<{ id: Id }, ExerciseDetailView | null>;
  "exercise.create": M<{ input: NewExerciseInput }, Exercise>;
  "exercise.update": M<{ id: Id; patch: ExercisePatch }, void>;
  "exercise.fork": M<{ id: Id; patch?: ExercisePatch; sessionExerciseId?: Id }, Exercise>;
  "exercise.delete": M<{ id: Id }, void>;
  "exercise.recentIds": M<{ days: number }, Id[]>;
  "exercise.ghost": M<{ exerciseId: Id; excludeSessionExerciseId?: Id; routineId?: Id }, GhostSet[]>;
  "exercise.lastNote": M<{ exerciseId: Id; excludeSessionExerciseId?: Id }, string | null>;
  "exercise.favorites": M<Void, ExerciseFavorite[]>;
  "exercise.setFavorite": M<{ exerciseId: Id; favorite: boolean }, void>;
  "exercise.prefs": M<Void, ExercisePref[]>;
  "exercise.setUnit": M<{ exerciseId: Id; unit: WeightUnit | null }, void>;
  "exercise.setExcluded": M<{ exerciseId: Id; excluded: boolean }, void>;
  "machine.list": M<Void, Machine[]>;
  "machine.catalogSearch": M<{ query: string; category?: string | null; limit?: number }, MachineCatalogEntry[]>;
  "machine.catalogCategories": M<Void, string[]>;
  "machine.create": M<{ input: NewMachineInput }, Machine>;
  "machine.update": M<{ id: Id; patch: MachinePatch }, void>;
  "machine.delete": M<{ id: Id }, void>;
  "metric.list": M<Void, Metric[]>;
  "metric.create": M<{ input: NewMetricInput }, Metric>;
  "metric.setExercises": M<{ metricId: Id; exerciseIds: Id[] }, void>;
  "metric.delete": M<{ id: Id }, void>;
  "condition.list": M<Void, TrackedCondition[]>;
  "condition.setTracked": M<{ metricId: Id; tracked: boolean }, void>;

  // coach / prefs
  "coach.record": M<{ input: NewCoachEvent; id?: Id }, CoachEvent>;
  "coach.events": M<{ ruleId?: string; since?: Ms; limit?: number }, CoachEvent[]>;
  "prefs.get": M<Void, UserPrefs | null>;
  "prefs.update": M<{ patch: UserPrefsPatch }, void>;

  // routines / programs
  "routine.folders": M<Void, RoutineFolder[]>;
  "routine.createFolder": M<{ name: string }, RoutineFolder>;
  "routine.renameFolder": M<{ id: Id; name: string }, void>;
  "routine.reorderFolders": M<{ ids: Id[] }, void>;
  "routine.deleteFolder": M<{ id: Id }, void>;
  "routine.list": M<Void, RoutineListItem[]>;
  "routine.detail": M<{ routineId: Id }, RoutineDetail | null>;
  "routine.create": M<{ input: NewRoutineInput }, Routine>;
  "routine.update": M<{ routineId: Id; input: NewRoutineInput }, void>;
  "routine.move": M<{ routineId: Id; folderId: Id | null }, void>;
  "routine.reorder": M<{ ids: Id[] }, void>;
  "routine.duplicate": M<{ routineId: Id; name?: string }, Routine>;
  "routine.delete": M<{ routineId: Id }, void>;
  "routine.updateValues": M<{ routineId: Id; performed: Array<{ routineExerciseId: Id; sets: Array<{ setNo: number; weightKg: number | null; reps: number | null; durationSec: number | null; distanceM: number | null }> }> }, void>;
  "program.list": M<Void, Program[]>;
  "program.active": M<Void, Program | null>;
  "program.create": M<{ source: Program["source"]; folderId: Id; config?: Record<string, Json> | null; libraryKey?: string | null }, Program>;
  "program.setActive": M<{ programId: Id; active: boolean }, void>;
  "program.updateConfig": M<{ programId: Id; config: Record<string, Json> }, void>;
  "program.delete": M<{ programId: Id }, void>;

  // measurements
  "measure.list": M<Void, Measurement[]>;
  "measure.upsert": M<{ measuredOn: LocalDate; patch: MeasurementPatch }, Measurement>;
  "measure.delete": M<{ id: Id }, void>;
  "measure.latestBodyweight": M<{ onOrBefore?: LocalDate }, number | null>;

  // media (local file URIs; blobs live in the app container)
  "media.url": M<{ path: string }, string | null>;
  "media.sessionList": M<{ sessionId: Id }, SessionMedia[]>;
  "media.recent": M<{ limit?: number }, SessionMedia[]>;
  "media.deleteSession": M<{ id: Id }, void>;
  /** `ids` = a session's media ids in the new order (positions rewritten 0..n). */
  "media.reorderSession": M<{ sessionId: Id; ids: Id[] }, void>;
  "media.clear": M<{ target: "exercise" | "progress"; id: Id }, void>;

  // export
  "export.all": M<Void, ExportBundle>;
  "token.list": M<Void, ApiToken[]>;

  // online-only (callAsync)
  "media.put": M<{ target: "machine" | "machineSetting" | "exercise" | "progress"; id: Id; fileUri: string; kind?: "image" | "video" }, { path: string | null; queued: boolean }>;
  "media.putSessionPhoto": M<{ sessionId: Id; fileUri: string; position: number }, SessionMedia>;
  /** Downloads a stored (server) photo into the local cache so `media.url` resolves it; no-op for local/cached paths. */
  "media.fetch": M<{ path: string }, { cached: boolean }>;
  "token.create": M<{ name: string }, { token: string; row: ApiToken }>;
  "token.revoke": M<{ id: Id }, void>;
  "exercise.publish": M<{ id: Id }, Exercise>;
  "account.delete": M<Void, { deleted: boolean }>;
}

export type MethodName = keyof EngineMethods;
export type ArgsOf<K extends MethodName> = EngineMethods[K]["args"];
export type ResultOf<K extends MethodName> = EngineMethods[K]["result"];

/** Methods that must use callAsync (network). All others are synchronous local calls. */
export const ASYNC_METHODS = [
  "media.put", "media.putSessionPhoto", "media.fetch", "token.create", "token.revoke", "exercise.publish", "account.delete",
] as const satisfies readonly MethodName[];

/** Tables whose changes should refetch each view family (used by useEngine). */
export const VIEW_TABLES: Record<string, string[]> = {
  "stats.get": ["sessions", "session_exercises", "set_logs", "exercises", "user_prefs"],
  "today.get": ["sessions", "session_exercises", "set_logs", "routines", "routine_exercises", "routine_sets", "user_prefs", "tracked_conditions", "metrics", "coach_events", "programs"],
  "session.get": ["sessions", "session_exercises", "set_logs", "exercises", "machines", "user_prefs", "session_media"],
  "history.page": ["sessions", "session_exercises", "set_logs"],
  "progress.get": ["sessions", "session_exercises", "set_logs", "measurements", "user_prefs"],
};

// ───────────────────────────── client surface ─────────────────────────────
/** Raw bridge exposed by the Expo module (WP5). Screens never import it. */
export interface RawBridge {
  boot(argsJson: string): string; // Envelope<BootInfo>
  call(method: string, argsJson: string): string; // Envelope<T>
  callAsync(method: string, argsJson: string): Promise<string>; // Envelope<T>
  /** Runs one push+pull cycle on a Rust thread. `jwt` is a fresh Clerk token; Rust verifies `sub` (B1). */
  syncRun(jwt: string): Promise<string>; // Envelope<SyncStatus>
  addListener(event: "onChange" | "onSyncStatus", cb: (json: string) => void): { remove(): void };
}

export interface Engine {
  /** B2: synchronous, never waits on Clerk or the network. */
  boot(args: BootArgs): BootInfo;
  call<K extends Exclude<MethodName, (typeof ASYNC_METHODS)[number]>>(method: K, args: ArgsOf<K>): ResultOf<K>;
  callAsync<K extends (typeof ASYNC_METHODS)[number]>(method: K, args: ArgsOf<K>): Promise<ResultOf<K>>;
  syncRun(jwt: string): Promise<SyncStatus>;
  subscribe(cb: (e: ChangeEvent) => void): () => void;
  subscribeSync(cb: (s: SyncStatus) => void): () => void;
}
