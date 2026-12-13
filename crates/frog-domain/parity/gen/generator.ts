import { generateProgram } from "../../../../packages/core/src/generator/generate";
import { nextPrescription, overloadStepKg } from "../../../../packages/core/src/generator/overload";
import { parseRoutineText } from "../../../../packages/core/src/generator/parse-routine";
import { rankSwaps } from "../../../../packages/core/src/generator/swap";
import { viewFromRoutines } from "../../../../packages/core/src/generator/routine-view";
import type { Rng } from "../rng";
import { MK, TIERS } from "../hist_common";
const EQ = ["barbell", "dumbbell", "machine", "cable", "bodyweight", "ez_bar", "other", null, "kettlebell"];
const ETYPES = ["weight_reps", "weight_reps", "weight_reps", "bodyweight_reps", "weighted_bodyweight", "duration", "assisted_bodyweight"];
const GM = ["pecs", "upper-pecs", "front-delts", "side-delts", "triceps", "lats", "mid-traps-rhomboids", "rear-delts", "biceps", "forearms", "quads", "hamstrings", "glutes", "calves", "abs", "erectors"];
const NAMES = ["Squat", "squat", "Äpfel", "bench", "Bench Press", "Row", "row 2", "Curl", "curl-b", "Z", "a", "B", "Éclair", "Leg press", "leg ext"];
function lib(r: Rng, n: number, joint = false) {
  return Array.from({ length: n }, (_, i) => {
    const nt = r.int(0, 3);
    const mt = nt === 0 && r.chance(0.5) ? null : Array.from({ length: nt }, (_, k) => ({ muscle: k === 0 && r.chance(0.9) ? r.pick(GM) : r.pick(MK), tier: r.pick(TIERS), ...(joint && r.chance(0.3) ? { role: r.pick(["primary", "secondary"]) } : {}) }));
    const e: any = { id: `e${i}`, name: r.pick(NAMES) + (r.chance(0.5) ? ` ${i % 4}` : ""), isCustom: r.chance(0.3), equipment: r.pick(EQ), exerciseType: r.pick(ETYPES), muscleTargets: mt, mechanic: r.pick([null, null, "compound", "isolation", ""]) };
    if (joint && r.chance(0.7)) e.jointActions = Array.from({ length: r.int(0, 3) }, () => r.pick(["knee-extension", "hip-extension", "elbow-flexion", "shoulder-flexion"]));
    return e;
  });
}
export default (r: Rng) => {
  const f: Record<string, { input: unknown; output: unknown }[]> = { generateProgram: [], nextPrescription: [], overloadStepKg: [], parseRoutineText: [], rankSwaps: [], viewFromRoutines: [] };
  // generateProgram: fixed TS test library + random
  const ex = (id: string, muscle: string, tier: string | null, equipment: string, secondary?: string, mechanic: string | null = null) => ({ id, name: id, isCustom: false, equipment, exerciseType: "weight_reps", muscleTargets: [{ muscle, tier }, ...(secondary ? [{ muscle: secondary, tier: null }] : [])], mechanic });
  const LIBRARY = [ex("squat", "quads", "S", "barbell", "glutes"), ex("leg-press", "quads", "A", "machine", "glutes"), ex("leg-ext", "quads", "B", "machine"), ex("rdl", "hamstrings", "S", "barbell", "glutes"), ex("bench", "pecs", "S", "barbell", "triceps"), ex("db-press", "pecs", "A", "dumbbell", "triceps"), ex("row", "lats", "S", "barbell", "biceps"), ex("pulldown", "lats", "A", "cable", "biceps"), ex("ohp", "front-delts", "S", "barbell", "triceps"), ex("curl", "biceps", "B", "dumbbell"), ex("crunch", "abs", null, "bodyweight")];
  const gp = (config: any, library: any[], excluded: string[] = [], weights: [string, number][] = []) => {
    const opts: any = {};
    if (excluded.length) opts.excludedIds = new Set(excluded);
    if (weights.length) opts.startingWeightsKg = new Map(weights);
    f.generateProgram.push({ input: [config, library, { excludedIds: excluded, startingWeightsKg: weights }], output: generateProgram(config, library, opts) });
  };
  gp({ goal: "muscle", experience: "beginner", equipment: ["dumbbell", "cable", "bodyweight"], daysPerWeek: 3, minutesPerWorkout: 45 }, LIBRARY);
  gp({ goal: "strength", experience: "advanced", equipment: ["barbell", "machine", "dumbbell", "cable"], daysPerWeek: 5, minutesPerWorkout: 90, focusMuscle: "biceps" }, LIBRARY, ["squat"], [["bench", 80]]);
  for (let i = 0; i < 120; i++) {
    const config: any = { goal: r.pick(["muscle", "strength", "general"]), experience: r.pick(["beginner", "intermediate", "advanced"]), equipment: EQ.filter((e) => e && r.chance(0.6)), daysPerWeek: r.pick([2, 3, 4, 5, 6]), minutesPerWorkout: r.pick([30, 45, 60, 75, 90]) };
    if (r.chance(0.4)) config.focusMuscle = r.pick([...GM, null, ""]);
    const library = i % 3 === 0 ? LIBRARY : lib(r, r.int(0, 60));
    const excluded = library.filter(() => r.chance(0.1)).map((e: any) => e.id);
    const weights = library.filter(() => r.chance(0.2)).map((e: any) => [e.id, r.pick([20, 42.5, 60])] as [string, number]);
    gp(config, library, excluded, weights);
  }
  // overload
  for (const eq of [...EQ, undefined]) f.overloadStepKg.push({ input: eq ?? null, output: overloadStepKg(eq as any) });
  for (let i = 0; i < 400; i++) {
    const nT = r.int(0, 5);
    const targets = Array.from({ length: nT }, (_, k) => ({ setNo: r.chance(0.9) ? k : r.int(0, 5), setType: r.pick(["normal", "normal", "warmup", "drop"]), targetWeightKg: r.pick([null, 60, 62.5, 100]), targetReps: r.pick([null, 8]), targetRepsMax: r.pick([null, 12, 12, 10, 8]) }));
    const performed = Array.from({ length: r.int(0, 8) }, () => ({ setNo: r.int(0, 5), weightKg: r.pick([null, 55, 60, 62.5, 65, 100, 102.5]), reps: r.pick([null, 6, 8, 10, 12, 13]), ...(r.chance(0.2) ? { setType: "normal" } : {}) }));
    const eq = r.pick([...EQ, undefined]);
    f.nextPrescription.push({ input: [targets, performed, eq ?? null], output: nextPrescription(targets as any, performed as any, eq as any) });
  }
  // parseRoutineText
  const SAMPLES = ["Push Day\nBench Press 3x8-10\nOHP 4 x 6\n- Lateral raise: 3×12–15\n1. Dips 3x10 @ 20kg\nrandom words\n\nTriceps 3x10, Curl 3x12", "3x5 Squat\n5x5\nx3 Row\r\nPull\r\nChins 4x6-8", "  \n• Deadlift 1x5\n2) Row 3 x 8", "Week 3 — heavy\nSquat 5x3"];
  const WORDS = ["Bench", "Squat", "3x8", "4 x 10-12", "5×5", "–", "-", "•", "1.", "2)", "Row", ":", ",", "kg", "20kg", "10x", "x10", "x", "×", "\u00a0", "\ufeff", "Ünï"];
  for (const t of SAMPLES) f.parseRoutineText.push({ input: t, output: parseRoutineText(t) });
  for (let i = 0; i < 300; i++) {
    const lines = Array.from({ length: r.int(0, 6) }, () => Array.from({ length: r.int(0, 6) }, () => r.pick(WORDS)).join(r.pick([" ", "", "  "])));
    const t = lines.join(r.pick(["\n", "\r\n"]));
    f.parseRoutineText.push({ input: t, output: parseRoutineText(t) });
  }
  // rankSwaps (regionOf provided as a map id -> region)
  for (let i = 0; i < 120; i++) {
    const library = lib(r, r.int(1, 30), true);
    const current = library[0];
    const regions: Record<string, string | null> = {};
    for (const e of library) regions[e.id] = r.pick(["r1", "r2", null]);
    const exclude = library.filter(() => r.chance(0.1)).map((e: any) => e.id);
    const ctx: any = { regionOf: (id: string) => regions[id] ?? null, currentRegion: r.pick(["r1", "r2", null]), excludeIds: new Set(exclude) };
    if (r.chance(0.4)) ctx.limit = r.int(0, 6);
    f.rankSwaps.push({ input: [current, library, { regions, currentRegion: ctx.currentRegion, excludeIds: exclude, limit: ctx.limit ?? null }], output: rankSwaps(current, library, ctx) });
  }
  // viewFromRoutines
  for (let i = 0; i < 100; i++) {
    const library = lib(r, 12, false);
    const lookup = Object.fromEntries(library.filter(() => r.chance(0.85)).map((e: any) => [e.id, { mechanic: e.mechanic, muscleTargets: e.muscleTargets }]));
    const routines = Array.from({ length: r.int(0, 3) }, (_, k) => ({ id: `r${k}`, name: `R${k}`, exercises: Array.from({ length: r.int(0, 4) }, () => ({ exerciseId: r.pick(library).id, ...(r.chance(0.6) ? { restSec: r.pick([null, 60, 120]) } : {}), sets: Array.from({ length: r.int(0, 4) }, () => ({ ...(r.chance(0.8) ? { setType: r.pick(["normal", "warmup", "warm-up", null]) } : {}), targetReps: r.pick([null, 5, 8]), targetRepsMax: r.pick([null, 10]), targetRirMin: r.pick([null, 1, 2]), targetRirMax: r.pick([null, 3]) })) })) }));
    const opts: any = r.chance(0.5) ? { schedule: { kind: "weekdays", days: [1, 3, 5] }, maxMinutes: 60, goal: "strength" } : {};
    f.viewFromRoutines.push({ input: [routines, lookup, opts], output: viewFromRoutines(routines as any, new Map(Object.entries(lookup)) as any, opts) });
  }
  return f;
};
