import * as T from "../../../../packages/core/src/domain/exercise-types";
import type { Rng } from "../rng";

export default (r: Rng) => {
  const f = {
    weightLabel: [] as any[], supportsEffort: [] as any[], isDurationType: [] as any[], isCompletableSet: [] as any[],
    isWeightRequired: [] as any[], isBarLoaded: [] as any[], typeFields: [] as any[], tables: [] as any[],
  };
  const add = (k: keyof typeof f, input: unknown, output: unknown) => f[k].push({ input, output });
  for (const t of T.EXERCISE_TYPES) {
    add("typeFields", t, T.TYPE_FIELDS[t]);
    add("supportsEffort", t, T.supportsEffort(t));
    add("isDurationType", t, T.isDurationType(t));
    for (const u of ["kg", "lb"]) add("weightLabel", [t, u], T.weightLabel(t, u));
    for (const e of [null, undefined, "barbell", "bodyweight", "machine", "dumbbell"]) add("isWeightRequired", [t, e ?? null], T.isWeightRequired(t, e));
  }
  for (const e of [null, "barbell", "ez_bar", "dumbbell", "machine", "plate"]) add("isBarLoaded", e, T.isBarLoaded(e));
  const nv = (x: () => number) => (r.chance(0.25) ? null : r.pick([0, 1, 2, 5, 0.5, -1, 30, x()]));
  for (let i = 0; i < 400; i++) {
    const t = r.pick(T.EXERCISE_TYPES);
    const s: any = {};
    for (const k of ["weightKg", "reps", "durationSec", "distanceM"]) if (r.chance(0.85)) s[k] = nv(() => r.int(0, 100));
    add("isCompletableSet", [t, s], T.isCompletableSet(t, s));
  }
  // vocab tables dumped whole for spot-check
  add("tables", null, {
    EXERCISE_TYPES: T.EXERCISE_TYPES, EXERCISE_TYPE_LABELS: T.EXERCISE_TYPE_LABELS, EQUIPMENT_KINDS: T.EQUIPMENT_KINDS,
    EQUIPMENT_LABELS: T.EQUIPMENT_LABELS, MECHANICS: T.MECHANICS, MECHANIC_LABELS: T.MECHANIC_LABELS,
    MOVEMENT_PATTERNS: T.MOVEMENT_PATTERNS, MOVEMENT_PATTERN_LABELS: T.MOVEMENT_PATTERN_LABELS, LATERALITY: T.LATERALITY,
    LATERALITY_LABELS: T.LATERALITY_LABELS, LATERALITY_EXPLAINERS: T.LATERALITY_EXPLAINERS, SET_TYPES: T.SET_TYPES,
    SET_TYPE_MARKERS: T.SET_TYPE_MARKERS, SET_TYPE_LABELS: T.SET_TYPE_LABELS,
  });
  return f;
};
