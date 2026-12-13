// Usage: bun crates/frog-domain/parity/run.ts [module...]
// Each parity/gen/<module>.ts default-exports (rng) => Record<fnName, Array<{input, output}>>.
// It must call the real TS function(s) from packages/core/src to produce `output`.
// Writes parity/fixtures/<module>.json. NaN/undefined/Infinity are normalized as JSON.stringify does.
import { readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { makeRng } from "./rng";

const dir = import.meta.dir;

// Fixtures stay small (repo budget: all fixtures < 2 MB). Per function keep the first HEAD cases (verbatim
// TS-test inputs), (coach's worked examples + curated variants sit in the first ~50) plus an evenly spaced sample of the seeded random ones, up to CAP bytes.
const HEAD_OF: Record<string, number> = { evaluateCoach: 60 }; // worked examples + curated variants that tests/coach_cases.rs addresses
const HEAD_DEFAULT = 6, TAIL = 0, CAP_DEFAULT = 7_000;
// WP2 big-structure functions get a larger per-function byte cap (total fixtures stay < 3 MB).
const CAP_OF: Record<string, number> = { computeRecords: 60_000, monthlyReport: 60_000, yearReview: 40_000, muscleDistribution: 40_000, setsPerMuscle: 30_000, distributionBetween: 30_000, mainExercises: 20_000, weeklyConsistency: 20_000, sevenDayMuscleSets: 20_000, reportableMonths: 15_000, generateProgram: 60_000, rankSwaps: 30_000, setsCsv: 40_000, buildSessionCard: 30_000, buildPrCard: 15_000, buildMonthCard: 25_000, buildYearCard: 25_000, buildExerciseRecordsCard: 30_000, measurementsCsv: 20_000, exportAll: 30_000, nextPrescription: 20_000, viewFromRoutines: 30_000, buildSnapshot: 20_000, updateValues: 30_000, activeProgram: 8_000 };
type Cases = { input: unknown; output: unknown }[];
function trim(o: Record<string, Cases>): Record<string, Cases> {
  const r: Record<string, Cases> = {};
  for (const [k, v] of Object.entries(o)) {
    const HEAD = HEAD_OF[k] ?? HEAD_DEFAULT, CAP = CAP_OF[k] ?? CAP_DEFAULT;
    const bytes = JSON.stringify(v).length;
    if (bytes <= CAP || v.length <= HEAD + TAIL) { r[k] = v; continue; }
    const keep = Math.max(HEAD, Math.floor((v.length * CAP) / bytes));
    const mid = v.slice(HEAD, v.length - TAIL), want = Math.max(0, keep - HEAD - TAIL);
    r[k] = [...v.slice(0, HEAD), ...Array.from({ length: want }, (_, i) => mid[Math.floor((i * mid.length) / want)]), ...v.slice(v.length - TAIL)];
  }
  return r;
}
const only = process.argv.slice(2);
const mods = readdirSync(join(dir, "gen")).filter((f) => f.endsWith(".ts")).map((f) => f.slice(0, -3)).filter((m) => !only.length || only.includes(m));
for (const m of mods) {
  const gen = (await import(join(dir, "gen", `${m}.ts`))).default as (r: ReturnType<typeof makeRng>) => Record<string, { input: unknown; output: unknown }[]>;
  const out = trim(gen(makeRng(1212)));
  // round-trip through JSON so fixtures hold exactly what Rust will see
  writeFileSync(join(dir, "fixtures", `${m}.json`), JSON.stringify(out));
  console.log(m, Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.length])));
}
