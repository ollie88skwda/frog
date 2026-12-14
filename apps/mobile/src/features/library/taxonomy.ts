// Mirrors packages/core domain/{anatomy,exercise-types}.ts (labels only; the engine owns filtering).
export const REGIONS = [
  { key: "chest", label: "Chest" }, { key: "back", label: "Back" }, { key: "legs", label: "Legs" },
  { key: "shoulders", label: "Shoulders" }, { key: "arms", label: "Arms" }, { key: "core", label: "Core" },
] as const;
export const MUSCLES: readonly { key: string; label: string; region: string }[] = [
  ["quads", "Quads", "legs"], ["hamstrings", "Hamstrings", "legs"], ["glutes", "Glutes", "legs"], ["adductors", "Adductors", "legs"], ["glute-med", "Glute med", "legs"],
  ["calves", "Calves", "legs"], ["hip-flexors", "Hip flexors", "legs"], ["pecs", "Pecs", "chest"], ["upper-pecs", "Upper pecs", "chest"],
  ["front-delts", "Front delts", "shoulders"], ["side-delts", "Side delts", "shoulders"], ["rear-delts", "Rear delts", "shoulders"], ["rotator-cuff", "Rotator cuff", "shoulders"],
  ["lats", "Lats", "back"], ["teres-major", "Teres major", "back"], ["mid-traps-rhomboids", "Mid traps / rhomboids", "back"], ["upper-traps", "Upper traps", "back"], ["erectors", "Erectors", "back"],
  ["biceps", "Biceps", "arms"], ["brachialis-brachioradialis", "Brachialis / brachioradialis", "arms"], ["triceps", "Triceps", "arms"], ["forearms", "Forearms", "arms"], ["abs", "Abs", "core"],
].map(([key, label, region]) => ({ key: key!, label: label!, region: region! }));
export const muscleLabel = (k: string) => MUSCLES.find((m) => m.key === k)?.label ?? k.replace(/[-_]/g, " ").replace(/^\w/, (x) => x.toUpperCase());

export const EXERCISE_TYPES: { key: string; label: string }[] = [
  { key: "weight_reps", label: "Weight & reps" }, { key: "bodyweight_reps", label: "Bodyweight reps" }, { key: "weighted_bodyweight", label: "Weighted bodyweight" },
  { key: "assisted_bodyweight", label: "Assisted bodyweight" }, { key: "duration", label: "Duration" }, { key: "weight_duration", label: "Weight & duration" },
  { key: "distance_duration", label: "Distance & duration" }, { key: "weight_distance", label: "Weight & distance" },
];
export const typeLabel = (k: string) => EXERCISE_TYPES.find((t) => t.key === k)?.label ?? k;
export type TypeFields = { weight: boolean; reps: boolean; duration: boolean; distance: boolean };
export const TYPE_FIELDS: Record<string, TypeFields> = {
  weight_reps: { weight: true, reps: true, duration: false, distance: false },
  bodyweight_reps: { weight: false, reps: true, duration: false, distance: false },
  weighted_bodyweight: { weight: true, reps: true, duration: false, distance: false },
  assisted_bodyweight: { weight: true, reps: true, duration: false, distance: false },
  duration: { weight: false, reps: false, duration: true, distance: false },
  weight_duration: { weight: true, reps: false, duration: true, distance: false },
  distance_duration: { weight: false, reps: false, duration: true, distance: true },
  weight_distance: { weight: true, reps: false, duration: false, distance: true },
};
export const fieldsOf = (t: string): TypeFields => TYPE_FIELDS[t] ?? TYPE_FIELDS.weight_reps!;

export const EQUIPMENT: { key: string; label: string }[] = [
  { key: "barbell", label: "Barbell" }, { key: "ez_bar", label: "EZ bar" }, { key: "dumbbell", label: "Dumbbell" }, { key: "machine", label: "Machine" },
  { key: "cable", label: "Cable" }, { key: "bodyweight", label: "Bodyweight" }, { key: "plate", label: "Plate" }, { key: "other", label: "Other" },
];
export const equipLabel = (k: string | null) => (k ? EQUIPMENT.find((e) => e.key === k)?.label ?? k.replace(/_/g, " ") : "");
