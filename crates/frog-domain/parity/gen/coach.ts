import { bodyweightSummary, sevenDayAverage } from "../../../../packages/core/src/coach/bodyweight";
import { DORMANT_RULES, dormantNotEvaluated } from "../../../../packages/core/src/coach/dormant";
import { brzycki, declinedMoreThan, median, round05 } from "../../../../packages/core/src/coach/e1rm";
import { evaluateCoach, evaluateExercise } from "../../../../packages/core/src/coach/evaluate";
import { clampRir, gridKg, nextLoad, roundToGrid } from "../../../../packages/core/src/coach/grid";
import { buildExHistory } from "../../../../packages/core/src/coach/history";
import { selectInSetNudges } from "../../../../packages/core/src/coach/nudges";
import { isDismissed, resolve } from "../../../../packages/core/src/coach/resolve";
import { localDayIndex, localMinuteOfDay, weekKey } from "../../../../packages/core/src/coach/time";
import type { CoachInput, CoachSession, CoachSet, PlannedTarget } from "../../../../packages/core/src/coach/types";
import { EX } from "../../../../packages/core/src/coach/fixtures/build";
import { fixture as c1 } from "../../../../packages/core/src/coach/fixtures/case-01";
import { fixture as c2 } from "../../../../packages/core/src/coach/fixtures/case-02";
import { fixture as c3 } from "../../../../packages/core/src/coach/fixtures/case-03";
import { fixture as c4 } from "../../../../packages/core/src/coach/fixtures/case-04";
import { fixture as c5 } from "../../../../packages/core/src/coach/fixtures/case-05";
import { fixture as c6 } from "../../../../packages/core/src/coach/fixtures/case-06";
import { fixture as c7 } from "../../../../packages/core/src/coach/fixtures/case-07";
import { fixture as c8 } from "../../../../packages/core/src/coach/fixtures/case-08";
import { fixture as c9 } from "../../../../packages/core/src/coach/fixtures/case-09";
import { fixture as c10 } from "../../../../packages/core/src/coach/fixtures/case-10";
import { fixture as c11 } from "../../../../packages/core/src/coach/fixtures/case-11";
import { fixture as c12 } from "../../../../packages/core/src/coach/fixtures/case-12";
import { fixture as c13 } from "../../../../packages/core/src/coach/fixtures/case-13";
import { fixture as c14 } from "../../../../packages/core/src/coach/fixtures/case-14";
import { fixture as c15 } from "../../../../packages/core/src/coach/fixtures/case-15";
import { fixture as c16 } from "../../../../packages/core/src/coach/fixtures/case-16";
import { fixture as c17 } from "../../../../packages/core/src/coach/fixtures/case-17";
import { fixture as c18 } from "../../../../packages/core/src/coach/fixtures/case-18";
import { fixture as c19 } from "../../../../packages/core/src/coach/fixtures/case-19";
import type { Rng } from "../rng";

const FIXTURES = [c1, c2, c3, c4, c5, c6, c7, c8, c9, c10, c11, c12, c13, c14, c15, c16, c17, c18, c19];
const DAY = 86_400_000;

/** JSON form of CoachInput: exercises Map -> array. */
const inJson = (i: CoachInput) => ({ ...i, exercises: [...i.exercises.values()] });
/** JSON form of CoachResult: perExercise Map -> array of [id, state] pairs. */
const outJson = (r: ReturnType<typeof evaluateCoach>) => ({ ...r, perExercise: [...r.perExercise.entries()] });

const EXS = Object.values(EX);
const exMeta = [
  ...EXS,
  { id: "curl", name: "Curl", equipment: "dumbbell", isCompound: false, muscleTargets: [{ muscle: "biceps", tier: "A" as const }], stepKg: 1 },
  { id: "press", name: "Press", equipment: null, isCompound: true, muscleTargets: [{ muscle: "front-delts", tier: "S" as const, role: "primary" as const }, { muscle: "triceps", tier: "A" as const }] },
  { id: "fly", name: "Fly", equipment: "cable", isCompound: false, muscleTargets: [{ muscle: "pecs", tier: "A" as const }, { muscle: "front-delts", tier: "B" as const }], stepKg: 2.5 },
  { id: "ezcurl", name: "EZ curl", equipment: "ez_bar", isCompound: false, muscleTargets: [{ muscle: "biceps", tier: "A" as const }] },
];

function randPlanned(r: Rng, isCompound: boolean): PlannedTarget {
  const rep = r.pick(isCompound ? [[5, 8], [4, 6], [6, 9], [3, 5], [5, 7]] : [[10, 15], [8, 12], [12, 15], [9, 13]]);
  const rirMin = r.pick([1, 2, 2, 2, 3, 0]);
  const p: PlannedTarget = { repsMin: rep[0], repsMax: rep[1], rirMin, rirMax: r.chance(0.8) ? rirMin : rirMin + 1, sets: r.int(1, 4) };
  if (r.chance(0.1)) p.isDeload = true;
  if (r.chance(0.1)) p.loadKg = r.int(20, 120);
  if (r.chance(0.15)) p.perSetRir = Array.from({ length: p.sets }, () => ({ min: r.int(0, 3), max: r.int(1, 4) }));
  return p;
}

function randSets(r: Rng, base: number, p: PlannedTarget, n: number): CoachSet[] {
  const out: CoachSet[] = [];
  for (let i = 0; i < n; i++) {
    const rir = r.chance(0.12) ? null : r.pick([p.rirMin, p.rirMin, p.rirMin, p.rirMax, p.rirMin + 1, 0, 1, 2, 3, 4, 5]);
    const reps = r.pick([p.repsMin, p.repsMax, p.repsMax, p.repsMax + 2, p.repsMax + 3, p.repsMin - 1, r.int(1, 14), p.repsMax]);
    const w = r.chance(0.04) ? null : r.chance(0.1) ? base * r.pick([0.2, 0.25, 0.3, 0.9]) : base + (i === 0 ? 0 : -r.pick([0, 0, 2.5, 5, 10]));
    const side = r.chance(0.1) ? r.pick(["left", "right"] as const) : null;
    out.push({
      setNo: i + 1,
      side,
      setType: r.chance(0.07) ? "warmup" : r.chance(0.05) ? r.pick(["drop", "failure"]) : "normal",
      weightKg: w == null ? null : Math.round(w * 2) / 2,
      reps: r.chance(0.03) ? null : Math.max(0, reps),
      rirMin: rir,
      rirMax: rir == null ? null : r.chance(0.2) ? rir + 1 : rir,
      completed: !r.chance(0.05),
    });
    if (side === "left") out.push({ ...out[out.length - 1], side: "right", reps: Math.max(1, (out[out.length - 1].reps ?? 5) - r.int(0, 2)) });
  }
  return out;
}

function randInput(r: Rng): CoachInput {
  const nEx = r.pick([1, 1, 1, 2, 3, 4]);
  const exs = Array.from({ length: nEx }, () => r.pick(exMeta));
  const uniq = [...new Map(exs.map((e) => [e.id, e])).values()];
  const exercises = r.chance(0.1) ? [...new Map([...uniq, ...r.pick([[EX.legext], [EX.squat], [EX.bench]])].map((e) => [e.id, e])).values()] : uniq;
  const n = r.pick([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14]);
  const t0 = Date.UTC(2026, 8, 1) + r.int(0, 600) * 60_000 * (r.chance(0.5) ? 1 : 0) + r.int(0, 20) * 60 * 60_000;
  const snapshot = r.chance(0.8);
  const planBy: Record<string, PlannedTarget> = {};
  const loadBy: Record<string, number> = {};
  for (const e of uniq) { planBy[e.id] = randPlanned(r, e.isCompound); loadBy[e.id] = r.int(4, 60) * 2.5; }
  const sessions: CoachSession[] = [];
  let t = t0;
  const baseSleep = r.pick([7.5, 5.5, 6.5, 8]);
  for (let i = 0; i < n; i++) {
    t += r.pick([2, 3, 3, 4, 5, 7, 8, 16, 21]) * DAY * (r.chance(0.9) ? 1 : 0.5) + r.int(0, 3) * 3_600_000;
    const blocks = uniq.filter(() => r.chance(0.8)).map((e) => {
      if (r.chance(0.12)) planBy[e.id] = { ...planBy[e.id], repsMin: planBy[e.id].repsMin + r.pick([-1, 1]), repsMax: planBy[e.id].repsMax + r.pick([-2, 2]) };
      if (r.chance(0.2)) loadBy[e.id] += r.pick([2.5, 5, -2.5, 0, 0]);
      const p = planBy[e.id];
      return { exerciseId: e.id, planned: snapshot && !r.chance(0.1) ? { ...p } : r.chance(0.5) ? null : undefined, sets: randSets(r, loadBy[e.id], p, r.int(1, 5)) };
    });
    const dup = blocks.length && r.chance(0.08) ? [{ ...blocks[0], planned: undefined }] : [];
    sessions.push({
      id: `s${i}`,
      startedAt: Math.round(t),
      endedAt: r.chance(0.2) ? null : Math.round(t) + 3_600_000,
      sleepH: r.chance(0.1) ? null : r.pick([baseSleep, baseSleep, 5, 5.9, 6, 7, 8, 4.5]),
      stress: r.chance(0.2) ? null : r.pick([2, 3, 5, 7, 8, 9]),
      carbsG: r.chance(0.2) ? null : r.pick([20, 40, 60, 80, 100, 55]),
      caffeineMg: r.chance(0.3) ? null : r.pick([0, 100, 150]),
      exercises: [...blocks, ...dup],
    });
  }
  if (r.chance(0.1)) sessions.reverse();
  const last = sessions.reduce((a, s) => Math.max(a, s.startedAt), 0);
  const tz = r.chance(0.6) ? 0 : r.pick([-480, -300, 60, 120, 330, 600, 780]);
  const o: CoachInput = {
    asOf: last + r.pick([3_600_000, 3_600_000, 0, 2 * DAY, 9 * DAY, 20 * DAY, 40 * DAY]),
    sessions,
    exercises: new Map(exercises.map((e) => [e.id, e])),
    prefs: { tzOffsetMin: tz },
  };
  const ordered = [...sessions].sort((a, b) => a.startedAt - b.startedAt);
  const pick = r.int(0, 9);
  if (pick < 6) o.currentSessionId = ordered[ordered.length - 1].id;
  else if (pick < 8) o.currentSessionId = r.pick(ordered).id;
  else if (pick === 8) o.currentSessionId = "missing";
  if (r.chance(0.5)) {
    o.plan = uniq.filter(() => r.chance(0.8)).map((e) => ({ exerciseId: e.id, planned: { ...randPlanned(r, e.isCompound), sets: r.int(1, 6) }, ...(r.chance(0.6) ? { dayKey: r.pick(["a", "b", "c"]) } : {}) }));
    if (r.chance(0.1)) o.plan.push({ exerciseId: "ghost", planned: randPlanned(r, true) });
  }
  if (r.chance(0.2)) o.prefs!.rulesOff = [r.pick(["C2c-stall", "C11", "C14", "C9d", "C5", "C4", "C7", "C1", "C19", "C9b", "C2c-overshoot", "C2c-progress"] as const)];
  if (r.chance(0.15)) o.prefs!.enabled = r.pick([true, false]);
  if (r.chance(0.2)) o.prefs!.features = r.pick([{}, { pain: true }, { caffeineTime: true, bedtime: true }, { goal: false }]);
  if (r.chance(0.4)) {
    const days = r.int(0, 20);
    o.bodyweight = Array.from({ length: r.int(0, 18) }, () => {
      const d = new Date(o.asOf - r.int(0, days + 14) * DAY);
      return { measuredOn: d.toISOString().slice(0, 10), kg: 70 + r.float(-2, 2) };
    });
    if (r.chance(0.1)) o.bodyweight.push({ measuredOn: "bad-date", kg: 70 });
  }
  return o;
}


/** Regular multi-week training so weekly rules (C11/C12/C14/C10), stalls, drift, C7, C19 fire. */
function structuredInput(r: Rng): CoachInput {
  const uniq = [...new Map(r.pick([[EX.squat, EX.legext], [EX.bench, EX.row], [EX.squat], [EX.legext], [EX.deadlift, EX.squat, EX.bench]]).map((e: any) => [e.id, e])).values()] as any[];
  const weeks = r.int(3, 9), perWeek = r.int(2, 4);
  const t0 = Date.UTC(2026, 8, 7, r.int(6, 19), r.pick([0, 30]));
  const pl: Record<string, PlannedTarget> = {}, load: Record<string, number> = {};
  for (const e of uniq) { pl[e.id] = { ...randPlanned(r, e.isCompound), sets: r.int(2, 5), isDeload: undefined, perSetRir: undefined, loadKg: undefined }; load[e.id] = r.int(8, 40) * 2.5; }
  const mode = r.pick(["flat", "decline", "rise", "noisy", "top", "drift_hi", "drift_lo", "crash"]);
  const sleepMode = r.pick([7.5, 5.5, "mix"]);
  const sessions: CoachSession[] = [];
  let k = 0;
  for (let w = 0; w < weeks; w++) for (let d = 0; d < perWeek; d++) {
    const t = t0 + (w * 7 + d * Math.floor(7 / perWeek)) * DAY;
    const exercises = uniq.map((e) => {
      const p = pl[e.id];
      const decl = mode === "decline" ? 1 - 0.04 * w : mode === "rise" ? 1 + 0.02 * w : mode === "noisy" ? 1 + r.float(-0.12, 0.05) : 1;
      const crashNow = mode === "crash" && w === weeks - 1 && d === perWeek - 1;
      const wt = Math.round(load[e.id] * decl * (crashNow ? 0.72 : 1) * 2) / 2;
      const rirT = mode === "drift_hi" ? p.rirMax + 3 : mode === "drift_lo" ? Math.max(0, p.rirMin - 2) : p.rirMin;
      const reps = mode === "top" ? p.repsMax + (r.chance(0.3) ? 2 : 0) : mode === "flat" ? p.repsMin + 1 : r.int(p.repsMin, p.repsMax);
      const sets: CoachSet[] = Array.from({ length: p.sets }, (_, i) => ({ setNo: i + 1, side: null, setType: "normal", weightKg: wt, reps, rirMin: rirT, rirMax: rirT, completed: true }));
      if (r.chance(0.15)) sets.push({ setNo: 99, side: null, setType: "normal", weightKg: Math.round(wt * 0.2), reps: 10, rirMin: 4, rirMax: 4, completed: true });
      return { exerciseId: e.id, planned: r.chance(0.92) ? { ...p } : null, sets };
    });
    sessions.push({ id: `w${k++}`, startedAt: t, endedAt: t + 3_600_000, sleepH: mode === "crash" && w === weeks - 1 && d === perWeek - 1 ? 5 : sleepMode === "mix" ? r.pick([5, 5.5, 7, 8, 6]) : sleepMode, stress: r.pick([3, 4, 8, 9]), carbsG: r.chance(0.8) ? r.pick([30, 40, 80, 100, 90, 35, 85]) : null, caffeineMg: 100, exercises });
  }
  const last = sessions[sessions.length - 1];
  const input: CoachInput = { asOf: last.startedAt + r.pick([3_600_000, 3_600_000, 4 * DAY, 8 * DAY]), currentSessionId: r.chance(0.7) ? last.id : undefined, sessions, exercises: new Map(uniq.map((e) => [e.id, e])), prefs: { tzOffsetMin: r.pick([0, 0, 120, -420]) } };
  if (r.chance(0.7)) input.plan = uniq.map((e, i) => ({ exerciseId: e.id, planned: { ...pl[e.id], sets: r.int(2, 5) }, dayKey: r.chance(0.5) ? "a" : undefined }));
  if (input.plan && r.chance(0.2)) input.plan.push({ exerciseId: "extra", planned: pl[uniq[0].id], dayKey: "a" });
  if (r.chance(0.3)) {
    const sq = uniq.length > 1 ? { ...EX.legext, id: "legext2", name: "Leg ext 2" } : { ...EX.legext, id: "legext2", name: "Leg ext 2" };
    input.exercises.set("legext2", sq as any);
    if (!input.plan) input.plan = [];
    input.plan.push({ exerciseId: "legext2", planned: { ...pl[uniq[0].id], sets: r.int(1, 6) }, dayKey: "a" });
    sessions[sessions.length - 1].exercises.push({ exerciseId: "legext2", planned: null, sets: [] });
  }
  return input;
}

/** Stalled compound after two range changes, no heavier shift left -> C3 / lighter / add_set branches. */
function c3Input(r: Rng): CoachInput {
  const e = EX.squat;
  const sets = r.pick([2, 3, 5]);
  const ranges = [[5, 8], [4, 6], [3, 5]];
  const sessions: CoachSession[] = [];
  let t = Date.UTC(2026, 8, 7, 18);
  let k = 0;
  const rowOf = (rg: number[], wt: number, ns: number): CoachSession => ({
    id: `c${k++}`, startedAt: t, endedAt: t + 3_600_000, sleepH: 7.5, stress: 3, carbsG: 60, caffeineMg: 0,
    exercises: [{ exerciseId: "squat", planned: { repsMin: rg[0], repsMax: rg[1], rirMin: 2, rirMax: 2, sets: ns }, sets: Array.from({ length: ns }, (_, i) => ({ setNo: i + 1, side: null, setType: "normal", weightKg: wt, reps: rg[0] + 1, rirMin: 2, rirMax: 2, completed: true })) }],
  });
  const useAdd = r.chance(0.5);
  for (const [ri, rg] of ranges.entries()) {
    const n = ri === 2 ? r.int(7, 9) : r.int(1, 2);
    for (let i = 0; i < n; i++) { t += 3 * DAY; sessions.push(rowOf(rg, 100, ri === 2 && useAdd ? sets + 1 : sets)); }
  }
  const last = sessions[sessions.length - 1];
  return { asOf: last.startedAt + 3_600_000, currentSessionId: last.id, sessions, exercises: new Map([[e.id, e]]), prefs: {}, plan: r.chance(0.5) ? [{ exerciseId: "squat", planned: { repsMin: 3, repsMax: 5, rirMin: 2, rirMax: 2, sets: r.int(1, 6) } }] : undefined };
}

export default (r: Rng) => {
  const f: Record<string, { input: unknown; output: unknown }[]> = {};
  const add = (k: string, input: unknown, output: unknown) => (f[k] ??= []).push({ input, output });

  // --- the 19 worked-example fixtures verbatim (+ every point) ---
  const allInputs: CoachInput[] = [];
  for (const fx of FIXTURES) for (const p of fx.points) allInputs.push(p.input);
  // + inputs from coach.test.ts/rules.test.ts shapes (dismiss/asOf shifts, prefs variants)
  const base = c16.points[0].input;
  const variants: CoachInput[] = [
    { ...base, prefs: { enabled: false } },
    { ...base, prefs: { rulesOff: ["C2c-stall"] } },
    { ...base, asOf: base.asOf + 27 * DAY, prefs: { dismissed: [{ ruleId: "C2c-stall", exerciseId: "squat", scope: "exercise_4w", at: base.asOf }] } },
    { ...base, asOf: base.asOf + 29 * DAY, prefs: { dismissed: [{ ruleId: "C2c-stall", exerciseId: "squat", scope: "exercise_4w", at: base.asOf }] } },
    { ...base, prefs: { dismissed: [{ ruleId: "C2c-stall", exerciseId: null, scope: "rule", at: 0 }] } },
  ];
  const id0 = evaluateCoach(base).suggestions.find((s) => s.ruleId === "C2c-stall")?.id;
  variants.push({ ...base, prefs: { dismissed: [{ suggestionId: id0, ruleId: "C2c-stall", exerciseId: "squat", scope: "once", at: base.asOf }] } });
  allInputs.push(...variants);
  const randoms = [...Array.from({ length: 110 }, () => randInput(r)), ...Array.from({ length: 220 }, () => structuredInput(r)), ...Array.from({ length: 30 }, () => c3Input(r))];
  const seen = new Set<string>();
  for (const i of [...allInputs, ...randoms]) {
    const o = evaluateCoach(i);
    add("evaluateCoach", inJson(i), outJson(o));
    for (const id of [...new Set(i.sessions.flatMap((s) => s.exercises.map((e) => e.exerciseId))), "nonexistent"].slice(0, 1)) {
      const e = evaluateExercise(i, id);
      if (f.evaluateExercise === undefined || f.evaluateExercise.length < 120) add("evaluateExercise", [inJson(i), id], e);
      const ex = i.exercises.get(id);
      if (ex) {
        const sess = [...i.sessions].filter((s) => s.startedAt <= i.asOf).sort((a, b) => a.startedAt - b.startedAt);
        if ((f.buildExHistory?.length ?? 0) < 120) add("buildExHistory", [id, sess, i.plan?.find((p) => p.exerciseId === id)?.planned ?? null], buildExHistory(id, sess, i.plan?.find((p) => p.exerciseId === id)?.planned ?? null));
      }
    }
    // resolve / isDismissed over real suggestions
    const sugg = [...o.suggestions, ...o.suppressed];
    for (const s of sugg.slice(0, 3)) {
      const key = `${s.id}`;
      if (seen.has(key + i.asOf)) continue;
      seen.add(key + i.asOf);
      const dismissed = [{ ruleId: s.ruleId, exerciseId: s.exerciseId, scope: r.pick(["once", "exercise_4w", "rule"] as const), at: i.asOf - r.int(0, 40) * DAY, ...(r.chance(0.3) ? { suggestionId: s.id } : {}) }];
      const rulesOff = r.chance(0.2) ? [s.ruleId] : [];
      if ((f.isDismissed?.length ?? 0) < 120) add("isDismissed", [s, dismissed, rulesOff, i.asOf], isDismissed(s, dismissed, rulesOff, i.asOf));
    }
    const pool = sugg.map((s) => { const { supersededBy, suppressedBy, ...rest } = s as any; return rest; });
    const bad = r.chance(0.3);
    const opts = { exercises: i.exercises, dismissed: [], rulesOff: [], asOf: i.asOf, badDayExercises: new Set(bad ? pool.map((s: any) => s.exerciseId).filter(Boolean) : []) };
    const rr = resolve(pool, opts);
    if ((f.resolve?.length ?? 0) < 150) add("resolve", { suggestions: pool, exercises: [...i.exercises.values()], asOf: i.asOf, badDayExercises: [...opts.badDayExercises] }, rr);
    // nudges
    const setsLogged: Record<string, number> = {};
    for (const s of pool) if (s.exerciseId) setsLogged[s.exerciseId] = r.int(0, 3);
    const nsess = { setsLogged: new Map(Object.entries(setsLogged)), shownIds: r.chance(0.4) ? pool.slice(0, r.int(0, 3)).map((s: any) => s.id) : undefined, dismissedRules: r.chance(0.3) ? [r.pick(["C9d", "C5", "C4", "C2c-stall"])] : undefined };
    if ((f.selectInSetNudges?.length ?? 0) < 120) add("selectInSetNudges", [pool, { ...nsess, setsLogged }], selectInSetNudges(pool, nsess));
  }

  // --- time / bodyweight / e1rm / grid ---
  for (let k = 0; k < 300; k++) {
    const ms = Date.UTC(2026, r.int(0, 11), r.int(1, 28), r.int(0, 23), r.int(0, 59)) + (r.chance(0.1) ? -r.int(0, 2e11) : 0);
    const tz = r.pick([0, -480, 60, 330, 600, -300]);
    add("localDayIndex", [ms, tz], localDayIndex(ms, tz));
    add("localMinuteOfDay", [ms, tz], localMinuteOfDay(ms, tz));
    const ws = r.pick([0, 1]);
    add("weekKey", [ms, tz, ws], weekKey(ms, tz, ws));
    const end = Math.floor(ms / DAY);
    const entries = Array.from({ length: r.int(0, 20) }, () => ({ measuredOn: new Date((end - r.int(0, 18)) * DAY).toISOString().slice(0, 10), kg: 60 + r.float(0, 10) }));
    add("sevenDayAverage", [entries, end], sevenDayAverage(entries, end));
    const bwIn = r.chance(0.1) ? undefined : entries;
    add("bodyweightSummary", [bwIn ?? null, end], bodyweightSummary(bwIn, end));
    const l = r.pick([0, -5, 20, 60, 97.5, 100, r.float(1, 250)]), rp = r.pick([0, 1, 5, 8, 10, 30, 36, 40, r.int(1, 15)]), ri = r.pick([0, 1, 2, 3, -1, 5, 40]);
    add("brzycki", [l, rp, ri], brzycki(l, rp, ri));
    const x = r.float(0, 300);
    add("round05", x, round05(x));
    const xs = Array.from({ length: r.int(1, 8) }, () => r.float(0, 200));
    add("median", xs, median(xs));
    const pv = r.float(50, 200);
    const cv = pv * r.float(0.9, 1.05), fr = r.pick([0.025, 0.1]);
    add("declinedMoreThan", [pv, cv, fr], declinedMoreThan(pv, cv, fr));
    const ex = r.pick([...exMeta, { id: "x", name: "X", equipment: null, isCompound: false, muscleTargets: [] }, { id: "y", name: "Y", equipment: "machine", isCompound: true, muscleTargets: [], stepKg: 0 }]);
    add("gridKg", ex, gridKg(ex as any));
    const from = r.pick([0.5, 1, 2.5, 10, 20, 40, 60, 97.5, 100, r.float(1, 200)]);
    add("nextLoad", [ex, from], nextLoad(ex as any, from));
    const g = r.pick([0.5, 1, 2.5]);
    add("roundToGrid", [from, g], roundToGrid(from, g));
    const rir: [number, number] = [r.int(-1, 5), r.int(-1, 5)];
    const comp = r.chance(0.5);
    add("clampRir", [rir, comp], clampRir(rir, comp));
  }
  for (const feats of [undefined, {}, { pain: true }, { caffeineTime: true, bedtime: true, proteinG: true }, Object.fromEntries(["caffeineTime", "bedtime", "pain", "goal", "cardioTimes", "runningMode", "repSpeed", "proteinG"].map((k) => [k, true]))])
    add("dormantNotEvaluated", feats ?? null, dormantNotEvaluated(feats as any));
  add("DORMANT_RULES", null, DORMANT_RULES);
  return f;
};
