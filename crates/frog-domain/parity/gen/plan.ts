import { lastPerformedByRoutine, suggestRoutineId } from "../../../../packages/core/src/domain/plan";
import type { Rng } from "../rng";
const DAY = 86_400_000;
export default (r: Rng) => {
  const f: Record<string, { input: unknown; output: unknown }[]> = { lastPerformedByRoutine: [], suggestRoutineId: [] };
  const ids = ["push", "pull", "legs", "a", "b", "c", "extra"];
  const folders = [null, "F", "G"];
  const NOW = 1.785e12;
  for (let i = 0; i < 300; i++) {
    const hist = Array.from({ length: r.int(0, 10) }, () => ({ routineId: r.chance(0.1) ? null : r.pick(ids), endedAt: r.chance(0.15) ? null : NOW - r.int(0, 30) * DAY }));
    const m = lastPerformedByRoutine(hist);
    f.lastPerformedByRoutine.push({ input: hist, output: Object.fromEntries(m) });
    const routines = r.pick(ids.map((_, k) => k)) >= 0 ? ids.filter(() => r.chance(0.6)).map((id) => ({ id, folderId: r.pick(folders) })) : [];
    const last = new Map<string, number>();
    for (const id of ids) if (r.chance(0.6)) last.set(id, NOW - r.int(0, 6) * DAY);
    const pf = r.pick([null, "F", "G", "none"]);
    f.suggestRoutineId.push({ input: [routines, Object.fromEntries(last), pf], output: suggestRoutineId(routines, last, pf) });
    if (r.chance(0.2)) f.suggestRoutineId.push({ input: [routines, Object.fromEntries(last), null], output: suggestRoutineId(routines, last, undefined) });
  }
  return f;
};
