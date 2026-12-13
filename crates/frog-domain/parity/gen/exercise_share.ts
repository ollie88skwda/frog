import { resolveExerciseShare } from "../../../../packages/core/src/domain/exercise-share";
import type { Rng } from "../rng";
export default (r: Rng) => {
  const out: { input: unknown; output: unknown }[] = [];
  const add = (o: any) => out.push({ input: o, output: resolveExerciseShare(o ?? undefined) });
  for (const o of [null, {}, { share: false }, { share: false, machineId: "m1" }, { machineId: "m1" }, { machineId: "m1", share: true }, { machineId: "" }, { share: true }]) add(o);
  for (let i = 0; i < 100; i++) { const o: any = {}; if (r.chance(0.6)) o.share = r.pick([true, false]); if (r.chance(0.5)) o.machineId = r.pick(["m1", "", "abc"]); add(o); }
  return { resolveExerciseShare: out };
};
