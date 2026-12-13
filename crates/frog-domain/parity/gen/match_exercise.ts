import { isConfidentMatch, matchExerciseName, normalizeExerciseName, sameExerciseName, MATCH_CONFIDENCE_THRESHOLD } from "../../../../packages/core/src/domain/match-exercise";
import type { Rng } from "../rng";
export default (r: Rng) => {
  const f: Record<string, { input: unknown; output: unknown }[]> = { normalizeExerciseName: [], sameExerciseName: [], matchExerciseName: [], isConfidentMatch: [], MATCH_CONFIDENCE_THRESHOLD: [{ input: null, output: MATCH_CONFIDENCE_THRESHOLD }] };
  const words = ["bench", "press", "rear", "delt", "flyes", "flies", "pull", "ups", "up", "squat", "squats", "row", "rows", "barbell", "cable", "overhead", "ohp", "narrow", "grip", "leg", "extension", "machine", "ss", "s", "bass", "Bench", "PRESS", "t-bar", "3/4", "curl", "é"];
  const label = () => Array.from({ length: r.int(0, 4) }, () => r.pick(words)).join(r.pick([" ", "  ", "-", " - ", "!", "_"]));
  const CANDS = [{ id: "1", name: "Rear Delt Flyes" }, { id: "2", name: "Bench Press" }, { id: "3", name: "Pull Ups" }];
  const tq: [string, any[]][] = [["bench press", CANDS], ["rear delt flies", CANDS], ["squats", [{ id: "9", name: "Squat" }]], ["pull up", CANDS], ["banana smoothie", CANDS], ["incline press", CANDS], ["bench", CANDS], ["leg", [{ id: "7", name: "Leg Extension Machine" }]], ["press", [{ id: "2", name: "Bench Press" }, { id: "4", name: "Overhead Press" }]], ["bench press", [{ id: "2", name: "Bench Press" }, { id: "3", name: "Pull Ups" }, { id: "5", name: "Bench Press" }]], ["bench press", []], ["", CANDS], ["row", [{ id: "1", name: "Narrow Grip Pulldown" }, { id: "2", name: "Seated Row" }]], ["row boat", [{ id: "9", name: "Row Row Row Machine" }]], ["OHP", [{ id: "1", name: "Overhead Press", aliases: ["OHP"] }, { id: "2", name: "Bench Press" }]], ["military press", [{ id: "1", name: "Overhead Press", aliases: ["Military Press"] }]], ["overhead press", [{ id: "1", name: "Overhead Press", aliases: null }]]];
  const doMatch = (q: string, c: any[]) => {
    const m = matchExerciseName(q, c);
    f.matchExerciseName.push({ input: [q, c], output: m });
    if (m) for (const th of [null, 0.3, 0.6, 0.9, 1]) f.isConfidentMatch.push({ input: [m, th], output: isConfidentMatch(m, th ?? undefined) });
  };
  for (const [q, c] of tq) doMatch(q, c);
  for (const [a, b] of [["Rear-Delt  Flyes!", ""], ["Tricep Pushdowns", "Tricep Pushdown"], ["  Back-Squat!!  ", "back squat"], ["Barbell Row", "Cable Row"]]) { f.normalizeExerciseName.push({ input: a, output: normalizeExerciseName(a) }); f.sameExerciseName.push({ input: [a, b], output: sameExerciseName(a, b) }); }
  for (let i = 0; i < 500; i++) {
    const a = label(), b = r.chance(0.4) ? a.toUpperCase() : label();
    f.normalizeExerciseName.push({ input: a, output: normalizeExerciseName(a) });
    f.sameExerciseName.push({ input: [a, b], output: sameExerciseName(a, b) });
    const cands = Array.from({ length: r.int(0, 5) }, (_, k) => {
      const c: any = { id: String(k), name: label() };
      if (r.chance(0.4)) c.aliases = r.chance(0.15) ? null : Array.from({ length: r.int(0, 2) }, label);
      if (r.chance(0.2)) c.muscle = "chest";
      return c;
    });
    if (r.chance(0.4) && cands.length) cands.push({ ...cands[0], id: "dup" });
    doMatch(r.chance(0.5) ? a : r.pick(cands.length ? cands : [{ name: a }]).name ?? a, cands);
  }
  return f;
};
