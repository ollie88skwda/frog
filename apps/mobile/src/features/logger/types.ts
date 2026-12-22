// Public contract of the reusable Logger (spec: design L2 "Logger component API" + RIR final).
export type FieldKey = "weight" | "reps" | "time" | "distance" | "rir";
export type LoggerValues = Partial<Record<FieldKey, number | null>>;
export type LoggerState = "peek" | "open" | "typing";
export type LoggerKind = "work" | "warmup" | "timed" | "distance";
export type RirSource = "session" | "last" | "plan" | "history";
export type LoggerUnits = { weight: "kg" | "lb"; distance: "km" | "mi" };

export type LoggerProps = {
  exercise: string;
  /** "Set 3" | "Warm-up 2" | "Edit set 2" */
  setLabel: string;
  /** unilateral: shows a fern pill in the header. */
  side?: "Left" | "Right";
  kind: LoggerKind;
  /** which value cards exist, in order (weight/reps/time/distance, then rir when the type supports effort). */
  fields: FieldKey[];
  /** display units (weight in unit, time in seconds, distance in km|mi). */
  values: LoggerValues;
  unit: LoggerUnits["weight"];
  distanceUnit?: LoggerUnits["distance"];
  rirSource?: RirSource | null;
  /** quiet hint under RIR when source is "plan", e.g. "plan 1–2". */
  rirPlan?: string | null;
  mode: "log" | "edit";
  state: LoggerState;
  selected: FieldKey;
  /** inline validation message under the cards ("Add a weight to log this set"). */
  error?: string | null;
  /** true when the exercise has a draft the user typed (shows a small dot). */
  draft?: boolean;
  onState: (s: LoggerState) => void;
  onSelect: (f: FieldKey) => void;
  /** ruler drag, -/+ and pad all land here with the new display-unit value. */
  onAdjust: (f: FieldKey, v: number | null) => void;
  onRir: (n: number) => void;
  onLog: () => void;
  onMenu?: () => void;
  /** "Now" strip: set number, the set list menu, the set note and the top-set mark (web session panel). */
  setNumber: number;
  topSet?: boolean;
  note?: string;
  onNow: () => void;
  onNote: () => void;
  /** last-time comparison under the weight and reps columns. */
  compare?: Partial<Record<FieldKey, { text: string; state: "none" | "same" | "up" | "down" }>>;
  onDelete?: () => void;
  /** bottom safe-area inset in pt. */
  bottomInset: number;
  /** short screens (SE class). */
  compact: boolean;
};
