import { DEFAULT_TRACKED_CONDITIONS, isConditionTracked } from "../../../../packages/core/src/domain/conditions";
import type { Rng } from "../rng";
export default (r: Rng) => {
  const out: { input: unknown; output: unknown }[] = [];
  const ids = [...DEFAULT_TRACKED_CONDITIONS, "x", "y", "z"];
  for (let i = 0; i < 300; i++) {
    const id = r.pick(ids);
    const prefs = Array.from({ length: r.int(0, 4) }, () => ({ metricId: r.pick(ids), tracked: r.chance(0.5) }));
    const defaults = r.pick([null, [], ["x"], ["y", "z"], [...DEFAULT_TRACKED_CONDITIONS]]);
    out.push({ input: [id, prefs, defaults], output: isConditionTracked(id, prefs, defaults ?? undefined) });
  }
  return { isConditionTracked: out, DEFAULT_TRACKED_CONDITIONS: [{ input: null, output: DEFAULT_TRACKED_CONDITIONS }] };
};
