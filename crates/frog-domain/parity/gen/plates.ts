import { platesFor } from "../../../../packages/core/src/domain/plates";
import type { Rng } from "../rng";
export default (r: Rng) => {
  const out: { input: unknown; output: unknown }[] = [];
  const add = (a: any[]) => out.push({ input: a, output: platesFor(a[0], a[1], a[2]) });
  add([100, 20, [25, 20, 10, 5, 2.5]]); add([52, 20, [35, 25, 10, 5]]); add([15, 20, [25, 10, 5]]);
  const sets = [[25, 20, 15, 10, 5, 2.5, 1.25], [45, 35, 25, 10, 5, 2.5], [20, 10, 5, 2, 1], [10, 10, 5, 0, -5], [], [25, 25, 25], [0.1, 0.3]];
  for (let i = 0; i < 400; i++) {
    const p = [...r.pick(sets)];
    if (r.chance(0.3)) p.sort(() => r.next() - 0.5);
    const bar = r.pick([0, 20, 15, 45, 10, r.int(0, 30)]);
    const t = r.chance(0.5) ? bar + r.int(0, 400) / 2 : r.float(-10, 400);
    add([t, bar, p]);
  }
  return { platesFor: out };
};
