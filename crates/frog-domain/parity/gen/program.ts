import { buildSavedConfig, parseSavedProgramConfig } from "../../../../packages/core/src/program/config";
import { applyDeload, deloadSetCount, deloadTriggered } from "../../../../packages/core/src/program/deload";
import { DEFAULT_ANSWERS, recommendTemplate } from "../../../../packages/core/src/program/recommend";
import { exerciseAvailable, pickMenuEntry, resolveTemplate, setTargets } from "../../../../packages/core/src/program/resolve";
import { PROGRAM_RULES } from "../../../../packages/core/src/program/rules";
import { blockStateAt, blockStateForWeek, blockWeek, fixedBlockWeeks, needsRestart, occurrencesPerWeek, restartLoadKg, sessionsPerWeek } from "../../../../packages/core/src/program/schedule";
import { PROGRAM_TEMPLATES, templateById } from "../../../../packages/core/src/program/templates";
import { fitToMinutes, validateProgram } from "../../../../packages/core/src/program/validate";
import { maintainSets, repsFor, viewOf } from "../../../../packages/core/src/program/view";
import { estimateMinutes, summarizeSession, weeklyFrequency, weeklySets } from "../../../../packages/core/src/program/volume";
import type { Rng } from "../rng";

const MUSCLES = ["quads", "hamstrings", "glutes", "pecs", "upper-pecs", "lats", "mid-traps-rhomboids", "side-delts", "calves", "biceps", "triceps", "abs"];
const REGIONS = ["quads-vasti", "quads-rf", "hams-hinge", "hams-biarticular", "glutes", "triceps-long", "biceps", "side-delts", "calves-gastroc", "chest", "upper-chest", "back", "vertical-press", "trunk"];
const ROLES = ["main-compound", "compound", "isolation"];
const DAY = 86_400_000;
const rec = (a: any) => { const x: any = recommendTemplate(a); return x.kind === "template" ? { kind: "template", templateId: x.template.id } : x; };

export default (r: Rng) => {
  const f: Record<string, { input: unknown; output: unknown }[]> = {};
  const add = (k: string, input: unknown, output: unknown) => ((f[k] ??= []).push({ input, output }));
  const sub = (xs: string[]) => xs.filter(() => r.chance(0.3));
  const range = (lo: number, hi: number): [number, number] => { const a = r.int(lo, hi); return [a, a + r.int(0, 8)]; };

  // ---- templates dump ----
  add("programTemplates", null, PROGRAM_TEMPLATES);
  for (const id of ["frog-default", "research-a", "research-b", "research-c", "nope", ""]) add("templateById", id, templateById(id) ?? null);
  add("defaultAnswers", null, DEFAULT_ANSWERS);
  add("programRules", null, PROGRAM_RULES);

  // ---- random builders ----
  const schedule = () => r.chance(0.5)
    ? { kind: "interval", everyDays: r.pick([1, 2, 3]) }
    : { kind: "weekdays", days: Array.from({ length: r.int(0, 6) }, () => r.int(0, 6)) };
  const rx = () => ({
    sets: r.pick([0, 1, 2, 3, 3, 4, 5, 6, 7, 8]), reps: range(1, 12), rir: [r.int(0, 3), r.int(0, 6)] as [number, number],
    restSec: r.pick([[60, 90], [30, 45], [120, 180], [90, 120], [150, 240]] as [number, number][]), warmup: r.pick(["ramp2", "ramp1", "none"]),
  });
  const viewSlot = (i: number) => {
    const direct = sub(MUSCLES), indirect = sub(MUSCLES);
    const s: any = { slot: r.pick(["a", "b", "c", "1", "2", "3"]) + (r.chance(0.5) ? "" : String(i)), role: r.pick(ROLES), credits: { direct: direct.length ? direct : [r.pick(MUSCLES)], indirect }, rx: rx() };
    if (r.chance(0.8)) s.region = r.pick(REGIONS);
    if (r.chance(0.5)) s.firstSetMax = r.chance(0.7);
    return s;
  };
  const randView = (): any => {
    const ns = r.pick([1, 1, 2, 3]);
    const v: any = {
      schedule: schedule(), rotation: r.pick(["same", "cycle"]),
      sessions: Array.from({ length: ns }, (_, k) => ({ id: "s" + k, name: "S" + k, slots: Array.from({ length: r.int(0, 9) }, (_, i) => viewSlot(i)) })),
      block: r.pick([null, PROGRAM_TEMPLATES[0].block, PROGRAM_TEMPLATES[3].block, { kind: "fixed", fixed: { trainingWeeks: 4, deloadWeek: null, retestWeek: false }, deload: PROGRAM_TEMPLATES[0].block.deload }]),
      goal: r.pick(["muscle", "strength", "general", "maintain"]),
    };
    if (r.chance(0.7)) v.philosophy = { repBias: r.pick(["heavy", "research"]), firstSet: r.pick(["off", "top", "max"]) };
    if (r.chance(0.6)) v.maxMinutes = r.pick([0, 20, 30, 45, 60, 75, 90, 120]);
    return v;
  };
  const randOverrides = (t: any) => Array.from({ length: r.int(0, 4) }, () => {
    const slot = r.pick(t.sessions.flatMap((s: any) => s.slots.map((x: any) => x.slot)));
    const o: any = { slot };
    if (r.chance(0.5)) o.session = r.pick(t.sessions.map((s: any) => s.id));
    if (r.chance(0.5)) o.sets = r.pick([0, 0.4, 1, 1.5, 2.5, 3, 5, 9]);
    if (r.chance(0.3)) o.reps = range(1, 20);
    if (r.chance(0.3)) o.rir = range(0, 4);
    if (r.chance(0.3)) o.restSec = r.pick([[30, 60], [60, 90], [120, 180]]);
    if (r.chance(0.15)) o.exerciseId = "lib" + r.int(0, 20);
    if (r.chance(0.1)) o.remove = true;
    return o;
  });
  const phil = () => ({ firstSet: r.pick(["off", "top", "max"]), repBias: r.pick(["heavy", "research"]), grouping: r.pick(["joint_action", "region"]) });
  const answers = () => ({ schedule: schedule(), goal: r.pick(["muscle", "strength", "general", "maintain"]), status: r.pick(["new", "intermediate", "experienced"]), equipment: r.pick([DEFAULT_ANSWERS.equipment, ["barbell"], ["machine", "cable"], ["dumbbell"], []]), minutes: r.pick([30, 45, 60, 75, 90]) });

  // library
  const names = [...new Set(PROGRAM_TEMPLATES.flatMap((t) => t.sessions.flatMap((s) => s.slots.flatMap((x) => x.menu.map((m) => m.matchKey)))))];
  const EQ = [null, "barbell", "dumbbell", "machine", "cable", "bodyweight", "other", "ez_bar", "plate"];
  const randLib = () => names.filter(() => r.chance(0.7)).map((name, i) => ({
    id: "lib" + i + (r.chance(0.1) ? "" : ""), name: r.chance(0.1) ? name.toLowerCase() + "s" : name, isCustom: r.chance(0.1), equipment: r.pick(EQ),
    exerciseType: r.pick(["weight_reps", "weight_reps", "weight_reps", "bodyweight_reps", "weighted_bodyweight", "duration", "distance"]), muscleTargets: null, mechanic: null,
  }));

  // ---- TS test inputs (resolve.test / templates.test / validate.test) ----
  for (const t of PROGRAM_TEMPLATES) {
    const lib = names.map((name, i) => ({ id: `ex-${i}`, name, isCustom: false, equipment: "machine", exerciseType: "weight_reps", muscleTargets: null, mechanic: null }));
    add("resolveTemplate", [t.id, lib, {}], resolveTemplate(t, lib, {}));
    add("validateProgram", viewOf(t), validateProgram(viewOf(t)));
    add("weeklySets", viewOf(t), weeklySets(viewOf(t)));
    for (const mm of [30, 56, 66, 120]) { const v = { ...viewOf(t), maxMinutes: mm }; add("validateProgram", v, validateProgram(v)); add("fitToMinutes", [v, mm], fitToMinutes(v, mm)); }
    for (const ph of ["off", "top", "max"]) for (const rb of ["heavy", "research"]) {
      const o = { philosophy: { ...t.philosophy, firstSet: ph, repBias: rb } };
      add("viewOf", [t.id, o], viewOf(t, o as any));
    }
    add("viewOf", [t.id, { answers: { goal: "maintain", minutes: 60 } }], viewOf(t, { answers: { goal: "maintain", minutes: 60 } }));
    add("viewOf", [t.id, { answers: { schedule: { kind: "weekdays", days: [1, 4] } } }], viewOf(t, { answers: { schedule: { kind: "weekdays", days: [1, 4] } } }));
    add("viewOf", [t.id, {}], viewOf(t));
    add("viewOf", [t.id, null], viewOf(t));
    for (const b of ["frog-default"]) void b;
  }

  // ---- schedule ----
  const sun = new Date(2026, 0, 4, 12).getTime();
  for (const s of [{ kind: "interval", everyDays: 2 }, { kind: "interval", everyDays: 1 }, { kind: "weekdays", days: [1, 3, 5] }, { kind: "weekdays", days: [] }]) {
    add("sessionsPerWeek", s, sessionsPerWeek(s as any));
    for (const ns of [0, 1, 2, 3]) { const v = { schedule: s, sessions: Array.from({ length: ns }, (_, i) => ({ id: "" + i, name: "", slots: [] })) }; add("occurrencesPerWeek", v, occurrencesPerWeek(v as any)); }
  }
  for (const [c, t] of [[0, 1], [2, 5], [4, 5]] as any) void c, void t;
  for (let i = 0; i < 300; i++) {
    const s: any = schedule(); const start = sun + r.int(-20, 60) * DAY + r.int(0, 86_399) * 1000; const now = start + r.int(-3, 90) * DAY + r.int(-40_000, 40_000) * 1000;
    add("blockWeek", [s, start, now], blockWeek(s, start, now));
    const fw = r.pick([0, 0, 1, 3]);
    void fw;
  }
  for (const t of PROGRAM_TEMPLATES) {
    add("fixedBlockWeeks", t.block, t.block.kind === "fixed" ? fixedBlockWeeks(t.block) : null);
    for (let w = 0; w <= 14; w++) add("blockStateForWeek", [t.block, w], blockStateForWeek(t.block, w));
    add("blockStateForWeek", [t.block, null], blockStateForWeek(t.block, null));
  }
  const fixeds = [
    { trainingWeeks: 4, deloadWeek: null, retestWeek: false }, { trainingWeeks: 4, deloadWeek: null, retestWeek: true },
    { trainingWeeks: 3, deloadWeek: 4, retestWeek: true, weekRir: { 2: [1, 2] }, holdLoadWeeks: [1, 2] }, { trainingWeeks: 3, deloadWeek: 2, retestWeek: false, holdLoadWeeks: [] },
  ];
  for (const fx of fixeds) {
    const b: any = { kind: "fixed", fixed: fx, deload: PROGRAM_TEMPLATES[0].block.deload };
    add("fixedBlockWeeks", b, fixedBlockWeeks(b));
    for (let w = 0; w <= 7; w++) add("blockStateForWeek", [b, w], blockStateForWeek(b, w));
  }
  for (const n of [4, 5, 6]) for (let w = 1; w <= 14; w++) { const b: any = { kind: "continuous", deload: { ...PROGRAM_TEMPLATES[0].block.deload, everyWeeks: n } }; add("blockStateForWeek", [b, w], blockStateForWeek(b, w)); }
  for (let i = 0; i < 200; i++) {
    const t = r.pick(PROGRAM_TEMPLATES as any) as any; const s: any = schedule(); const start = r.chance(0.2) ? null : sun + r.int(0, 30) * DAY; const now = sun + r.int(-5, 80) * DAY;
    add("blockStateAt", [t.block, s, start, now], blockStateAt(t.block, s, start, now));
  }
  for (const d of [0, 13, 14, 15, 30]) add("needsRestart", d, needsRestart(d));
  for (let i = 0; i < 150; i++) {
    const p = r.pick([0, -5, 20, 60, 100, 102.5, r.float(1, 200)]), st = r.pick([0, 1, 2, 2.5, 5, 1.25, 0.5]), pct = r.chance(0.5) ? undefined : r.pick([80, 85, 90, 70.5]);
    add("restartLoadKg", [p, st, pct ?? null], pct === undefined ? restartLoadKg(p, st) : restartLoadKg(p, st, pct));
  }

  // ---- deload ----
  for (let n = -1; n <= 12; n++) for (const fr of [undefined, 0.5, 0.25, 0.75, 1]) add("deloadSetCount", [n, fr ?? null], fr === undefined ? deloadSetCount(n) : deloadSetCount(n, fr));
  const setTypes = ["normal", "warmup", "warm-up", "drop", undefined];
  for (let i = 0; i < 150; i++) {
    const exs = Array.from({ length: r.int(0, 3) }, (_, k) => ({
      exerciseId: "e" + k, orderIndex: k, ...(r.chance(0.3) ? { restSec: 90, note: "n", supersetGroup: null } : {}),
      sets: Array.from({ length: r.int(0, 7) }, (_, j) => { const o: any = { setNo: j, setType: r.pick(setTypes) }; if (r.chance(0.7)) o.targetWeightKg = r.pick([null, 40, 82.5]); if (r.chance(0.5)) { o.targetReps = 5; o.targetRepsMax = 8; } if (r.chance(0.4)) { o.targetRirMin = 1; o.targetRirMax = 2; } return o; }),
    }));
    const rule = r.chance(0.5) ? undefined : { setFraction: r.pick([0.5, 0.34, 0.75, 1]), rir: [r.int(2, 4), r.int(3, 5)] };
    add("applyDeload", [exs, rule ?? null], rule ? applyDeload(exs as any, rule as any) : applyDeload(exs as any));
  }
  for (const a of [[100, 97, 94], [100, 97, 96], [100, 97.5, 95], [100, 90], [100, 97, 100, 97], [], [0, 0, 0], [100, -1, 5]]) add("deloadTriggered", [a, null], deloadTriggered(a));
  for (let i = 0; i < 200; i++) {
    const n = r.int(0, 6); let cur = r.float(50, 200); const a = Array.from({ length: n }, () => (cur *= r.pick([0.96, 0.98, 0.99, 1, 1.02, 0.975, 0.9])));
    const rule = r.chance(0.5) ? undefined : { e1rmDropPct: r.pick([1, 2.5, 5]), consecutiveWeeks: r.pick([1, 2, 3]) };
    add("deloadTriggered", [a, rule ?? null], rule ? deloadTriggered(a, rule as any) : deloadTriggered(a));
  }

  // ---- recommend ----
  for (let i = 0; i < 50; i++) { const a: any = answers(); add("recommendTemplate", a, rec(a)); }
  for (const d of [[1, 3, 5], [1, 2, 4, 5, 6], [1], [], [1, 2], [1, 2, 3, 4]]) for (const goal of ["muscle", "maintain"]) { const a: any = { ...DEFAULT_ANSWERS, goal, schedule: { kind: "weekdays", days: d } }; add("recommendTemplate", a, rec(a)); }
  add("recommendTemplate", DEFAULT_ANSWERS, rec(DEFAULT_ANSWERS));

  // ---- view/volume/validate with random templates + mutations ----
  for (const n of [0, 1, 2, 3, 4, 5, 8, 10, 0.5]) add("maintainSets", n, maintainSets(n));
  for (const t of PROGRAM_TEMPLATES) for (const s of t.sessions) for (const sl of s.slots) for (const rb of ["heavy", "research"]) add("repsFor", [{ role: sl.role, heavyReps: sl.heavyReps, rx: sl.rx }, rb], repsFor(sl as any, rb as any));
  for (let i = 0; i < 50; i++) {
    const t: any = r.pick(PROGRAM_TEMPLATES as any);
    const o: any = { overrides: randOverrides(t) };
    if (r.chance(0.5)) o.philosophy = phil();
    if (r.chance(0.6)) o.answers = { ...(r.chance(0.5) ? { schedule: schedule() } : {}), ...(r.chance(0.5) ? { goal: r.pick(["muscle", "strength", "general", "maintain"]) } : {}), ...(r.chance(0.5) ? { minutes: r.pick([30, 45, 60, 90]) } : {}) };
    const v = viewOf(t, o);
    add("viewOf", [t.id, o], v);
    add("weeklySets", v, weeklySets(v));
    add("validateProgram", v, validateProgram(v));
    if (v.maxMinutes) add("fitToMinutes", [v, v.maxMinutes], fitToMinutes(v, v.maxMinutes));
  }
  for (let i = 0; i < 60; i++) {
    const v = randView();
    add("weeklySets", v, weeklySets(v));
    add("occurrencesPerWeek", v, occurrencesPerWeek(v));
    const res = validateProgram(v); add("validateProgram", v, res);
    const mm = r.pick([20, 30, 45, 56, 60, 90]); add("fitToMinutes", [v, mm], fitToMinutes(v, mm));
    const s = v.sessions[0]; add("summarizeSession", [s.id, s.name, s.slots], summarizeSession(s.id, s.name, s.slots));
    add("estimateMinutes", s.slots, estimateMinutes(s.slots));
    add("weeklyFrequency", [v, r.pick(MUSCLES)], weeklyFrequency(v, r.pick(MUSCLES)));
  }
  // weeklyFrequency recomputed with the same muscle (above picks twice) -> redo deterministically
  f.weeklyFrequency = [];
  for (let i = 0; i < 50; i++) { const v = randView(); const m = r.pick(MUSCLES); add("weeklyFrequency", [v, m], weeklyFrequency(v, m)); }
  // targeted: SESSION_CAP receivers, 1-set slots, hip thrust, etc.
  const q = (sets: number, id: string, role = "isolation") => ({ slot: id, role, credits: { direct: ["quads"], indirect: [] }, rx: { sets, reps: [10, 15], rir: [1, 3], restSec: [60, 90], warmup: "none" } });
  for (const sess of [[[q(6, "q")], [q(2, "q")]], [[q(6, "q")], [q(5, "q")]], [[q(7, "a"), q(1, "b")]], [["a", "b", "c", "d", "e", "f"].map((id) => q(1, id))]]) {
    const v: any = { schedule: { kind: "interval", everyDays: 2 }, rotation: "cycle", sessions: sess.map((sl, i) => ({ id: "s" + i, name: "S", slots: sl })), block: null, goal: "muscle" };
    add("validateProgram", v, validateProgram(v));
  }

  // ---- resolve ----
  for (let i = 0; i < 50; i++) {
    const t: any = r.pick(PROGRAM_TEMPLATES as any); const lib = randLib();
    const o: any = {};
    if (r.chance(0.4)) o.philosophy = phil();
    if (r.chance(0.7)) o.answers = { goal: r.pick(["muscle", "maintain", "strength"]), minutes: 60, equipment: r.pick([DEFAULT_ANSWERS.equipment, ["barbell"], ["machine"], ["cable", "dumbbell"], []]), ...(r.chance(0.3) ? { schedule: schedule() } : {}) };
    if (r.chance(0.5)) o.overrides = randOverrides(t);
    const excl = r.chance(0.4) ? lib.filter(() => r.chance(0.2)).map((e) => e.id) : null;
    const sw = r.chance(0.4) ? Object.fromEntries(lib.filter(() => r.chance(0.5)).map((e) => [e.id, r.pick([20, 42.5, 100])])) : null;
    const input = { ...o, ...(excl ? { excludedIds: excl } : {}), ...(sw ? { startingWeightsKg: sw } : {}) };
    const real = { ...o, ...(excl ? { excludedIds: new Set(excl) } : {}), ...(sw ? { startingWeightsKg: new Map(Object.entries(sw)) } : {}) };
    add("resolveTemplate", [t.id, lib, input], resolveTemplate(t, lib, real));
  }
  for (let i = 0; i < 50; i++) {
    const lib = randLib(); const eq = r.chance(0.3) ? null : r.pick([["barbell"], ["machine", "cable"], [], DEFAULT_ANSWERS.equipment]); const ex = lib.filter(() => r.chance(0.1)).map((e) => e.id);
    for (const e of lib.slice(0, 3)) add("exerciseAvailable", [e, eq, ex], exerciseAvailable(e, eq ? new Set(eq) : null, new Set(ex)));
    const t: any = r.pick(PROGRAM_TEMPLATES as any); const sl: any = r.pick(r.pick(t.sessions as any[]).slots);
    add("pickMenuEntry", [sl.menu, lib.slice(0, 8)], pickMenuEntry(sl.menu, lib.slice(0, 8) as any));
    const pool = lib.filter((e) => !e.isCustom).map((e) => ({ ...e, name: r.chance(0.3) ? e.name.toUpperCase() : e.name }));
    add("pickMenuEntry", [sl.menu, pool], pickMenuEntry(sl.menu, pool as any));
    const slot = { rx: { ...rx(), sets: r.pick([0, 1, 2, 3, 5]) }, firstSetMax: r.pick([true, false, undefined]) };
    const fs = r.pick(["off", "top", "max"]); add("setTargets", [slot, fs], setTargets(slot as any, fs as any));
  }

  // ---- config ----
  const cfgs: any[] = [];
  for (const t of PROGRAM_TEMPLATES) for (let i = 0; i < 6; i++) {
    const a: any = answers(); const opts: any = {};
    if (r.chance(0.5)) opts.philosophy = phil(); if (r.chance(0.5)) opts.overrides = randOverrides(t);
    if (r.chance(0.5)) opts.startedAt = r.pick([null, 1700000000000, sun]); if (r.chance(0.5)) opts.everyWeeks = r.pick([4, 5, 6, 12]);
    const c = buildSavedConfig(t, a, opts); add("buildSavedConfig", [t.id, a, opts], c); cfgs.push(JSON.parse(JSON.stringify(c)));
  }
  add("buildSavedConfig", [PROGRAM_TEMPLATES[0].id, DEFAULT_ANSWERS, {}], buildSavedConfig(PROGRAM_TEMPLATES[0], DEFAULT_ANSWERS));
  for (const c of cfgs) {
    add("parseSavedProgramConfig", c, parseSavedProgramConfig(c));
    for (let i = 0; i < 6; i++) {
      const m = JSON.parse(JSON.stringify(c)); const k = r.int(0, 11);
      if (k === 0) m.block.everyWeeks = r.pick([12, 1, 4.5, 5.5, "x", null, 5.4999]);
      else if (k === 1) m.overrides = [...m.overrides, { slot: "1a", sets: 4 }, { nope: true }, 5, { slot: "x", reps: [1, "2"], exerciseId: 5, remove: false }];
      else if (k === 2) m.answers.minutes = r.pick([31, 90, "60"]);
      else if (k === 3) m.answers.goal = "bulk";
      else if (k === 4) m.answers.schedule = r.pick([{ kind: "interval", everyDays: 4 }, { kind: "weekdays", days: [1, 7] }, { kind: "weekdays", days: [1.5] }, { kind: "weekdays", days: "x" }, null, { kind: "weekdays", days: [0, 6] }]);
      else if (k === 5) m.philosophy = r.pick([{ firstSet: "bad", repBias: "research", grouping: "region" }, null, "x", {}]);
      else if (k === 6) m.block = r.pick([null, "x", { startedAt: "no" }, { startedAt: 5, fixed: { trainingWeeks: 5, deloadWeek: 6, retestWeek: true } }, { fixed: {} }]);
      else if (k === 7) delete m.templateId;
      else if (k === 8) m.answers.equipment = r.pick([["a", 5], "x", []]);
      else if (k === 9) delete m.overrides;
      else if (k === 10) m.answers.status = "pro";
      else m.block.startedAt = r.pick([Infinity, -5, 0, 1e12]);
      add("parseSavedProgramConfig", m, parseSavedProgramConfig(m));
    }
  }
  for (const j of [null, "x", 5, [], { goal: "muscle", daysPerWeek: 3 }, { templateId: "a", answers: {} }, { templateId: 5 }]) add("parseSavedProgramConfig", j, parseSavedProgramConfig(j));
  return f;
};
