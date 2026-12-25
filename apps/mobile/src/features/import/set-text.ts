import type { ImportDraftSet, WeightUnit } from "./core/draft";

/** One set the way it will be saved: "60 kg × 8". */
export function setText(s: ImportDraftSet, unit: WeightUnit): string {
  const load =
    s.weight == null ? null : `${Math.round(s.weight * 100) / 100} ${unit}`;
  const work = [
    s.reps == null ? null : load ? String(s.reps) : `${s.reps} reps`,
    s.durationSec ? `${Math.round(s.durationSec)} s` : null,
    s.distanceM ? `${Math.round(s.distanceM)} m` : null,
  ]
    .filter(Boolean)
    .join(", ");
  const what = load ? `${load} × ${work || "no reps"}` : work || "empty set";
  const side = s.side === "left" ? "Left " : s.side === "right" ? "Right " : "";
  return `${s.setType === "warmup" ? "Warm-up " : ""}${side}${what}`;
}
