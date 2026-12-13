import { shouldStartRest, startRest } from "../../../../packages/core/src/domain/rest-timer";
import { EXERCISE_TYPES } from "../../../../packages/core/src/domain/exercise-types";
import type { Rng } from "../rng";
export default (r: Rng) => {
  const f: Record<string, { input: unknown; output: unknown }[]> = { startRest: [], shouldStartRest: [] };
  for (const t of [0, 1_000_000, 1.7e12]) f.startRest.push({ input: t, output: startRest(t) });
  const st = [null, "normal", "warmup", "drop", "failure", "other"];
  for (const a of st) for (const b of st) for (const t of EXERCISE_TYPES) f.shouldStartRest.push({ input: [a, b, t], output: shouldStartRest(a, b, t) });
  return f;
};
