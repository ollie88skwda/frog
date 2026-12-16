// Pure plate math (kept RN-free so bun test can import it).
export type PlatesResult = { plates: number[]; remainder: number; belowBar: boolean };
const r3 = (n: number) => Math.round(n * 1000) / 1000;

/** Greedy per-side plates for a total weight (display unit). */
export function platesPerSide(totalDisplay: number, bar: number, plates: number[]): PlatesResult {
  if (!(totalDisplay > 0) || totalDisplay < bar) return { plates: [], remainder: 0, belowBar: totalDisplay > 0 && totalDisplay < bar };
  let side = r3((totalDisplay - bar) / 2);
  const out: number[] = [];
  for (const p of [...plates].filter((x) => x > 0).sort((a, b) => b - a)) {
    while (side + 1e-9 >= p) { out.push(p); side = r3(side - p); }
  }
  return { plates: out, remainder: r3(side * 2), belowBar: false };
}

export const DEFAULT_PLATES = {
  kg: { bar: 20, plates: [25, 20, 15, 10, 5, 2.5, 1.25] },
  lb: { bar: 45, plates: [45, 35, 25, 10, 5, 2.5] },
} as const;
export const PLATE_CHOICES = {
  kg: [25, 20, 15, 10, 5, 2.5, 2, 1.25, 1, 0.5],
  lb: [100, 55, 45, 35, 25, 10, 5, 2.5, 1.25],
} as const;
