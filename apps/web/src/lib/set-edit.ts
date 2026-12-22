import {
  type ExerciseType,
  isCompletableSet,
  kmToM,
  type LoggedSet,
  lbToKg,
  miToM,
  type NewSetInput,
  rirRange,
  TYPE_FIELDS,
  toDisplayDistance,
  toDisplayWeight,
} from "@frog/core";
import { formatMMSS, parseDuration } from "@/lib/format";

// Correcting a finished workout: text drafts in, minimal set patches out.

export type Unit = "kg" | "lb";
export type DistanceUnit = "km" | "mi";
type Units = { unit: Unit; distanceUnit: DistanceUnit };

export type SetDraft = {
  weight: string;
  reps: string;
  rir: string;
  duration: string;
  distance: string;
};

/** Per set id, the one thing to fix. */
export type SetErrors = Record<string, string>;

const str = (n: number | null) => (n == null ? "" : String(n));

export function draftOf(s: LoggedSet, u: Units): SetDraft {
  const r = rirRange(s);
  return {
    weight: str(
      s.weightKg == null ? null : toDisplayWeight(s.weightKg, u.unit),
    ),
    reps: str(s.reps),
    rir: r == null ? "" : r.min === r.max ? `${r.min}` : `${r.min}-${r.max}`,
    duration: s.durationSec == null ? "" : formatMMSS(s.durationSec),
    distance: str(
      s.distanceM == null
        ? null
        : toDisplayDistance(s.distanceM, u.distanceUnit),
    ),
  };
}

function decimal(raw: string): number | null | undefined {
  const t = raw.trim().replace(",", ".");
  if (t === "") return null;
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : undefined;
}

/**
 * The patch for one edited set, holding only the fields whose text changed.
 * An untouched weight is never written back: its displayed text is rounded, so
 * re-saving it would drift the stored kilograms. Null when nothing changed.
 */
export function patchFor(
  s: LoggedSet,
  draft: SetDraft,
  type: ExerciseType,
  u: Units,
): { patch: Partial<NewSetInput> | null } | { error: string } {
  const was = draftOf(s, u);
  const patch: Partial<NewSetInput> = {};
  const changed = (k: keyof SetDraft) => draft[k].trim() !== was[k];

  if (changed("weight")) {
    const n = decimal(draft.weight);
    if (n === undefined) return { error: "Weight should be a number." };
    patch.weightKg = n == null ? null : u.unit === "lb" ? lbToKg(n) : n;
  }
  if (changed("reps")) {
    const n = decimal(draft.reps);
    if (n === undefined || (n != null && !Number.isInteger(n)))
      return { error: "Reps should be a whole number." };
    patch.reps = n;
  }
  if (changed("distance")) {
    const n = decimal(draft.distance);
    if (n === undefined) return { error: "Distance should be a number." };
    patch.distanceM =
      n == null ? null : u.distanceUnit === "km" ? kmToM(n) : miToM(n);
  }
  if (changed("duration")) {
    const t = draft.duration.trim();
    if (t !== "" && !/^\d+(:[0-5]?\d)?$/.test(t))
      return { error: "Time should look like 1:30." };
    patch.durationSec = parseDuration(t);
  }
  if (changed("rir")) {
    const t = draft.rir.trim();
    const m = /^(\d+)(?:\s*[-–]\s*(\d+))?$/.exec(t);
    if (t !== "" && !m) return { error: "RIR should look like 2 or 2-3." };
    const a = m ? Number(m[1]) : null;
    const b = m ? Number(m[2] ?? m[1]) : null;
    patch.rir = null;
    patch.rirMin = a != null && b != null ? Math.min(a, b) : null;
    patch.rirMax = a != null && b != null ? Math.max(a, b) : null;
  }

  if (Object.keys(patch).length === 0) return { patch: null };
  if (
    !isCompletableSet(type, { ...s, ...patch }) &&
    isCompletableSet(type, s)
  ) {
    const f = TYPE_FIELDS[type];
    return {
      error: f.reps
        ? "Add at least 1 rep, or delete the set."
        : "Fill this in, or delete the set.",
    };
  }
  return { patch };
}
