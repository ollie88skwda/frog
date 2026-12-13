import { formatPrevious, formatPreviousSides, previousCells } from "../../../../packages/core/src/domain/previous";
import type { Rng } from "../rng";
export default (r: Rng) => {
  const f: Record<string, { input: unknown; output: unknown }[]> = { previousCells: [], formatPrevious: [], formatPreviousSides: [] };
  const fmt = (kg: number) => String(kg);
  const side = (): any => {
    const g: any = { weightKg: r.pick([null, 0, 40, 100, 30, 28, 22.5]), reps: r.pick([null, 0, 8, 10, 12]) };
    if (r.chance(0.2)) g.durationSec = r.pick([null, 0, 5, 65, 600, 3599, 61.5]);
    if (r.chance(0.2)) g.rir = r.pick([null, 0, 2]);
    return g;
  };
  const ghost = (): any => { const g = side(); if (r.chance(0.5)) g.otherSide = r.chance(0.2) ? null : r.chance(0.4) ? { ...g, otherSide: undefined } : side(); return g; };
  const tgt = () => ({ setNo: r.int(1, 5), targetWeightKg: r.pick([null, 50, 60]), targetReps: r.pick([null, 8]), setType: "normal" });
  const tests: any[] = [{ weightKg: 100, reps: 8 }, { weightKg: null, reps: 12 }, { weightKg: null, reps: null }, { weightKg: 40, reps: null }, { weightKg: 40, reps: 0 }, { weightKg: 40, reps: null, otherSide: { weightKg: 35, reps: null } }, { weightKg: 30, reps: 10, otherSide: { weightKg: 30, reps: 10 } }, { weightKg: 30, reps: 10, otherSide: { weightKg: 28, reps: 8 } }];
  for (const g of tests) { f.formatPrevious.push({ input: g, output: formatPrevious(g, fmt) }); f.formatPreviousSides.push({ input: g, output: formatPreviousSides(g, fmt) }); }
  f.previousCells.push({ input: [[tests[7]], [], null], output: previousCells([tests[7]], []) });
  for (let i = 0; i < 300; i++) {
    const g = ghost();
    f.formatPrevious.push({ input: g, output: formatPrevious(g, fmt) });
    f.formatPreviousSides.push({ input: g, output: formatPreviousSides(g, fmt) });
    const prior = Array.from({ length: r.int(0, 5) }, ghost), targets = Array.from({ length: r.int(0, 5) }, tgt);
    const mr = r.pick([null, 0, 3, 6]);
    f.previousCells.push({ input: [prior, targets, mr], output: previousCells(prior, targets, mr ?? undefined) });
  }
  return f;
};
