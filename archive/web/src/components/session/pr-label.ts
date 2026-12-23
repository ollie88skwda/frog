import type { PrType } from "@frog/core";

// The live PR toast says one or two words (boss 2026-12-11): the most telling
// record that fell, never a sentence. Order = which record names the toast
// when one set breaks several.
const SHORT: [PrType, string][] = [
  ["heaviest_weight", "Weight PR"],
  ["best_e1rm", "New PR"],
  ["best_set_reps", "Rep PR"],
  ["best_set_volume", "Volume PR"],
  ["best_time", "Time PR"],
  ["longest_distance", "Distance PR"],
  ["best_pace", "Pace PR"],
  ["best_session_reps", "Rep PR"],
  ["best_session_volume", "Volume PR"],
];

export function prToastLabel(types: PrType[]): string {
  for (const [t, label] of SHORT) if (types.includes(t)) return label;
  return "New best";
}
