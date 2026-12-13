import { checkSetForPR } from "../../../../packages/core/src/records/live";
import { computeRecords, setPrCandidates, topRecordValue } from "../../../../packages/core/src/records/records";
import type { Rng } from "../rng";
import { randHistory, randSet, TYPES } from "../hist_common";
const NOW = 1_783_944_000_000;
const ser = (res: ReturnType<typeof computeRecords>) => ({ byExercise: [...res.byExercise.values()].map((v) => ({ ...v, setRecords: [...v.setRecords.entries()] })), events: res.events });
export default (r: Rng) => {
  const f: Record<string, { input: unknown; output: unknown }[]> = { setPrCandidates: [], topRecordValue: [], computeRecords: [], checkSetForPR: [] };
  const S = (w: number | null, reps: number | null, setType = "normal") => ({ setType, weightKg: w, reps, durationSec: null, distanceM: null, setNo: 0, side: null });
  // TS test inputs (records.test.ts)
  const ses = (id: string, at: number, sets: any[], t = "weight_reps") => ({ sessionId: id, startedAt: at, exercises: [{ exerciseId: "ex1", exerciseType: t, sets }] });
  const cr = (h: any[], o?: any) => f.computeRecords.push({ input: [h, o ?? { includeWarmups: false }], output: ser(computeRecords(h, o ?? { includeWarmups: false })) });
  cr([ses("s1", 1, [S(100, 5)])]);
  cr([ses("s1", 1, [S(100, 5)]), ses("s2", 2, [S(100, 5)])]);
  cr([ses("s1", 1, [S(100, 5)]), ses("s2", 2, [S(105, 5), S(60, 12, "warmup")])]);
  cr([ses("s2", 2, [S(105, 5)]), ses("s1", 1, [S(100, 5)])], { includeWarmups: true });
  cr([ses("s1", 1, [S(100, 12)]), ses("s2", 2, [S(120, 5)])]);
  for (const t of TYPES) cr([ses("s1", 1, [{ ...S(20, 10), durationSec: 60, distanceM: 400 }], t), ses("s2", 2, [{ ...S(25, 12), durationSec: 90, distanceM: 600 }], t)]);
  const ids = ["a", "b", "c", "d", "e"];
  for (let i = 0; i < 80; i++) {
    const h = randHistory(r, NOW, r.int(0, 9), ids, 300);
    cr(h, { includeWarmups: r.chance(0.5) });
  }
  for (let i = 0; i < 400; i++) {
    const t = r.pick(TYPES), s = randSet(r, 0);
    f.setPrCandidates.push({ input: [t, s], output: setPrCandidates(t, s) });
    f.topRecordValue.push({ input: [t, s], output: topRecordValue(t, s) ?? null });
  }
  for (let i = 0; i < 150; i++) {
    const h = randHistory(r, NOW, r.int(1, 6), ["a", "b"], 200);
    const res = computeRecords(h, { includeWarmups: false });
    const rec = res.byExercise.get(r.pick(["a", "b", "zz"]));
    const t = r.pick(TYPES), s = randSet(r, 0);
    const snap = rec ? { ...rec, setRecords: [...rec.setRecords.entries()] } : null;
    f.checkSetForPR.push({ input: [snap, t, s], output: checkSetForPR(rec, t, s) });
  }
  return f;
};
