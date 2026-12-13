import { compareByStability, stabilityRank, STABILITY_RANK } from "../../../../packages/core/src/domain/stability";
import type { Rng } from "../rng";
export default (r: Rng) => {
  const f: Record<string, { input: unknown; output: unknown }[]> = { stabilityRank: [], compareByStability: [] };
  const eq = [...Object.keys(STABILITY_RANK), "zzz", "", "Machine", null];
  for (const e of eq) f.stabilityRank.push({ input: e, output: stabilityRank(e) });
  const names = ["Squat", "Leg press", "Lunge", "Goblet", "squat", "SQUAT", "Bench 2", "Bench 10", "bench-press", "Bench Press", "a", "A", "B", "", "Row", "Rows", "Curl 1", "curl 1", "Zottman", "Ab wheel", "ab-wheel"];
  const mk = () => { const o: any = {}; if (r.chance(0.9)) o.equipment = r.pick(eq); if (r.chance(0.9)) o.name = r.pick(names); return o; };
  for (let i = 0; i < 500; i++) { const a = mk(), b = mk(); f.compareByStability.push({ input: [a, b], output: compareByStability(a, b) }); }
  return f;
};
