import { parseSetUtterance } from "../../../../packages/core/src/domain/voice-parse";
import type { Rng } from "../rng";
export default (r: Rng) => {
  const out: { input: unknown; output: unknown }[] = [];
  const add = (t: string, u: "kg" | "lb") => out.push({ input: [t, u], output: parseSetUtterance(t, u) });
  const tv: [string, "kg" | "lb"][] = [["rear delt flies 250 lbs for 5 reps", "lb"], ["deadlift 100 kilos for 3", "lb"], ["squat 225 for 3", "kg"], ["bench press 225 8", "lb"], ["bench press 225 lbs 8 reps", "kg"], ["squat 5 x 5", "kg"], ["bicep curl 25 lbs", "kg"], ["pull ups for 10 reps", "kg"], ["pull ups for 10", "lb"], ["pull ups x 10", "lb"], ["dips by 12", "lb"], ["bench press for 8", "lb"], ["bench press for 225 lbs", "kg"], ["pull ups 10 reps", "kg"], ["bench press 225 reps", "kg"], ["bench press 225 things", "kg"], ["how much wood would a woodchuck chuck", "kg"], ["   ", "kg"]];
  for (const [t, u] of tv) add(t, u);
  const names = ["squat", "bench press", "pull ups", "x", "for", "by", "dips for", "ab wheel", "Curl", "row x", "3 sets", "T-bar row", "OHP"];
  const nums = ["5", "225", "7.5", "100.25", "10.", ".5", "0", "08", "12345678901234567890"];
  const units = ["lb", "lbs", "pound", "pounds", "kg", "kgs", "kilo", "kilos", "LBS", "Kg", "kilogram", "lbss"];
  const conns = ["for", "x", "by", "FOR", "X", "xx", ""];
  const tails = ["reps", "rep", "REPS", "repss", "things", "times", "", "reps please"];
  const ws = () => r.pick([" ", " ", " ", "  ", "\t", "\u00a0", ""]);
  for (let i = 0; i < 700; i++) {
    const parts: string[] = [r.pick(names)];
    const k = r.int(0, 6);
    if (k === 0) parts.push(r.pick(nums));
    else if (k === 1) parts.push(r.pick(nums), r.pick(units));
    else if (k === 2) parts.push(r.pick(nums), r.pick(conns), r.pick(nums));
    else if (k === 3) parts.push(r.pick(nums), r.pick(units), r.pick(conns), r.pick(nums), r.pick(tails));
    else if (k === 4) parts.push(r.pick(conns), r.pick(nums), r.pick(tails));
    else if (k === 5) parts.push(r.pick(nums), r.pick(units), r.pick(nums), r.pick(tails));
    else parts.push(r.pick(nums), r.pick(tails));
    let s = parts.filter((p) => p !== "" || r.chance(0.3)).join(ws() || " ");
    if (r.chance(0.15)) s = parts.join("");
    if (r.chance(0.2)) s = " " + s + "  ";
    add(s, r.pick(["kg", "lb"]));
  }
  return { parseSetUtterance: out };
};
