import { expect, test } from "bun:test";
import type { SessionBlockView } from "../../engine";
import { bestE1rmKg, extraAfterSwap, setTitle, workSetTotal } from "./model";

const block = (...sets: object[]) =>
  ({
    sets: sets.map((s) => ({
      setType: "normal",
      rir: null,
      rirMin: null,
      rirMax: null,
      ...s,
    })),
  }) as unknown as SessionBlockView;

test("the workout's estimated max follows the engine's rule", () => {
  // 102.5 x 6 at 3 RIR is 9 reps in total: 131.8, shown as 132 like the lift's own page
  expect(
    bestE1rmKg(
      block({ weightKg: 102.5, reps: 6, rir: 3, rirMin: 3, rirMax: 3 }),
    ),
  ).toBe(132);
  expect(bestE1rmKg(block({ weightKg: 100, reps: 5 }))).toBe(112.5);
  expect(bestE1rmKg(block({ weightKg: 62.5, reps: 15, rir: 2 }))).toBeNull();
  expect(
    bestE1rmKg(block({ weightKg: 60, reps: 5, setType: "warmup" })),
  ).toBeNull();
});

test("H2: warm-ups do not add sets to the lift swapped in", () => {
  const b = (of: number, warm: number, work: number, sides = false) =>
    ({
      prefill: { of },
      sets: [
        ...Array.from({ length: warm }, (_, i) => ({
          setNo: i,
          setType: "warmup",
          side: null,
        })),
        ...Array.from({ length: work }, (_, i) =>
          (sides ? ["left", "right"] : [null]).map((side) => ({
            setNo: warm + i,
            setType: "normal",
            side,
          })),
        ).flat(),
      ],
    }) as unknown as SessionBlockView;
  for (const warm of [0, 2])
    for (const sides of [false, true]) {
      expect(extraAfterSwap(b(4, warm, 0, sides), 0)).toBe(0); // 4 of 4
      expect(extraAfterSwap(b(4, warm, 2, sides), 0)).toBe(0); // 2 to go
      expect(extraAfterSwap(b(4, warm, 2, sides), 1)).toBe(1); // 2 planned and the one he added
      expect(extraAfterSwap(b(4, warm, 4, sides), 0)).toBe(0);
    }
  expect(
    [0, 2, 3].map((n) =>
      setTitle(b(4, 2, 2), { setNo: n, setType: n < 2 ? "warmup" : "normal" }),
    ),
  ).toEqual(["Warm-up", "Set 1", "Set 2"]);
});

test("an added set, once logged, is done and does not add another", () => {
  const b = (work: number) =>
    ({
      prefill: { of: 3 },
      sets: Array.from({ length: work }, (_, i) => ({
        setNo: i,
        setType: "normal",
      })),
    }) as unknown as SessionBlockView;
  expect([
    workSetTotal(b(0), 1),
    workSetTotal(b(3), 1),
    workSetTotal(b(4), 1),
    workSetTotal(b(4), 0),
  ]).toEqual([4, 4, 4, 4]);
});
