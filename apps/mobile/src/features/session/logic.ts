// Small rules behind the workout screens, kept free of React so bun test covers them.
import type { SessionBlockView, WeightUnit } from "../../engine/types";
import { groupSets, workDone } from "./model";
import { kgToUnit, unitToKg } from "./units";

/** Working sets done: warm-ups do not count and the two sides of a set are one. */
export const setsDone = (b: SessionBlockView) => workDone(b);
export const setsTotal = (b: SessionBlockView, extra = 0) =>
  Math.max(
    (b.prefill?.of ??
      b.snapshot.plannedSets ??
      b.planned.filter((p) => p.setType !== "warmup").length) + extra,
    workDone(b),
  );
/** Warm-up sets logged, both sides as one. */
export const warmupsDone = (b: SessionBlockView) =>
  groupSets(b.sets).filter((g) => g.warm).length;

/** Warm-ups belong to the exercise whose options were opened, which need not be the one on screen. */
export const warmupTarget = (menuBlockId: string, _currentBlockId: string) =>
  menuBlockId;
export const unqueueUndo = <T>(queue: T[], removed: T | undefined) =>
  removed ? [removed, ...queue] : [...queue];
/** The exercise's own rest reminder, else the one in Settings. 0 = none. */
export const restReminderSeconds = (
  exerciseSec: number | null | undefined,
  settingsSec: number,
) => (exerciseSec && exerciseSec > 0 ? exerciseSec : settingsSec);

/** "100 kilos" said on a lb exercise is converted; a bare number is already in the exercise's unit. */
export const spokenWeight = (
  p: { weightDisplay: number | null; unit: WeightUnit; unitExplicit: boolean },
  liftUnit: WeightUnit,
) =>
  p.weightDisplay == null || !p.unitExplicit || p.unit === liftUnit
    ? p.weightDisplay
    : kgToUnit(unitToKg(p.weightDisplay, p.unit), liftUnit);

/** The end to save, only when the engine asks for one (a workout logged for an earlier day); otherwise it uses now. */
export const finishEnd = (
  needsEnd: boolean,
  startedAt: number,
  minutes: number,
  now: number,
): { endedAt?: number } =>
  needsEnd ? { endedAt: Math.min(startedAt + minutes * 60_000, now) } : {};

/** The workout to continue when the engine refused to start another one, else null. */
export const openWorkoutId = (e: unknown): string | null => {
  const x = e as { code?: string; detail?: { openSessionId?: unknown } } | null;
  return x?.code === "SESSION_OPEN" &&
    typeof x.detail?.openSessionId === "string"
    ? x.detail.openSessionId
    : null;
};

/** Same steps and limits as Today's check-in. `start` is where the first tap counts from. */
export const conditionStep = (d: {
  type: string;
  unit?: string | null;
  name: string;
}) => {
  if (d.type === "scale") return { step: 1, min: 1, max: 10, start: 5 };
  if (d.unit === "h" || /sleep/i.test(d.name))
    return { step: 0.5, min: 0, max: 14, start: 7.5 };
  if (d.unit === "mg") return { step: 50, min: 0, max: 1000, start: 0 };
  return { step: 1, min: 0, max: 9999, start: 0 };
};

/** RIR has one more stop below 0: empty, "not logged". */
export const rirBump = (v: number | null, dir: 1 | -1): number | null => {
  if (v == null) return dir > 0 ? 0 : null;
  if (dir < 0) return v <= 0 ? null : Math.ceil(v) - 1;
  return Math.min(5, Math.floor(v) + 1);
};
