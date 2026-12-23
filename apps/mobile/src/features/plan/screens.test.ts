// Audit rows that are behaviour bugs (frog-audit-plan, and the plan rows of frog-audit-progress).
import { beforeEach, expect, test } from "bun:test";
import { engine, render, reset, seen } from "./testkit.test-support";

const { RoutinesList } = await import("./RoutinesList");
const { TodayScreen } = await import("../today/TodayScreen");
const { RoutineEditScreen } = await import("./RoutineEdit");
const { TrainerScreen } = await import("./Trainer");
const { MetricsScreen } = await import("../metrics/MetricsScreen");
const { ProgramSettingsSheet } = await import("./ProgramSettings");
const { ProgramBuilderScreen } = await import("./ProgramBuilder");
const { ExerciseDetailScreen } = await import("../library/ExerciseDetail");
const { ReportPromo } = await import("../today/Extras");

beforeEach(reset);
const h = (type: unknown, props: object = {}) => () => ({ type, props }) as never;
const open = () => engine.call("session.active", {});
const openCount = () => seen.calls.filter((c) => c.method.startsWith("session.start")).length;
const firstRoutine = () => engine.call("routine.list", {})[0]!.routine;
const list = () => render(h(RoutinesList, { more: false, onCloseMore: () => {}, reorder: false, onReorder: () => {} }));
const withProgram = (config: Record<string, unknown> = {}) => {
  const folder = engine.call("routine.createFolder", { name: "My folder" });
  engine.call("routine.move", { routineId: firstRoutine().id, folderId: folder.id });
  return engine.call("program.create", { source: "library", folderId: folder.id, config: config as never });
};

test("#1 Start never opens a second workout", () => {
  expect(open()).not.toBeNull();
  const s = list();
  s.press(`routine-start-${firstRoutine().id}`);
  expect(openCount()).toBe(0);
  expect(seen.alerts[0]?.title).toBe("You have a workout open");
  expect(seen.alerts[0]?.buttons.map((b) => b.text)).toEqual(["Continue it", "Cancel"]);
});

test("#2 deleting a folder says its routines are kept", () => {
  const folder = engine.call("routine.createFolder", { name: "Old" });
  const s = list();
  s.press(`folder-menu-${folder.id}`);
  s.press("folder-menu-delete");
  const said = seen.confirms[0]?.message ?? s.text();
  expect(said).toContain("move to No folder");
  expect(said).not.toContain("deleted with it");
});

test("#29 no 'Routine deleted' when the delete failed", () => {
  const s = list();
  const id = firstRoutine().id;
  const real = engine.call;
  engine.call = ((m: string, a: never) => {
    if (m === "routine.delete") throw new Error("disk full");
    return real.call(engine, m as never, a);
  }) as never;
  s.press(`routine-menu-${id}`);
  s.press("routine-menu-delete");
  if (seen.confirms[0]) s.act(seen.confirms[0].onConfirm);
  else s.press(s.byType("Dialog")[0]);
  expect(seen.toasts.map((t) => t.msg)).not.toContain("Routine deleted");
});

test("#3 an edited routine asks before it is thrown away", () => {
  const s = render(h(RoutineEditScreen, { id: firstRoutine().id }));
  expect(seen.guards.at(-1)).toBe(false);
  s.act(() => s.find("routine-name")!.props.onChangeText("Changed"));
  expect(seen.guards.at(-1)).toBe(true);
});

test("#6 Build my program opens the builder", () => {
  const real = engine.call;
  engine.call = ((m: string, a: never) => {
    const r = real.call(engine, m as never, a);
    return m === "today.get" ? { ...(r as object), routines: [], activeSession: null } : r;
  }) as never;
  render(h(TodayScreen)).press("today-build");
  expect(seen.pushed).toEqual(["/programs/build"]);
});

test("#7 Back on a template preview goes back where you came from", () => {
  const s = render(h(ProgramBuilderScreen, { template: "frog-default" }));
  s.act(() => s.find("screen-program-builder")!.props.onBack?.());
  expect(seen.pushed).toEqual(["back"]);
});

test("#10 Don't recommend again leaves the routine alone", () => {
  withProgram();
  const s = render(h(TrainerScreen));
  const menu = s.all().find((n) => n.props.testID?.startsWith("trainer-ex-menu-"));
  s.press(menu);
  s.press("trainer-ex-exclude");
  expect(seen.calls.filter((c) => c.method === "routine.update")).toEqual([]);
  expect(s.text()).toContain("Keep it here");
});

test("#11 rebuilding keeps the saved swaps and set edits, and settings never rebuild", () => {
  const overrides = [{ slot: "1a", sets: 5 }];
  withProgram({ templateId: "frog-default", answers: { schedule: { kind: "interval", everyDays: 2 }, goal: "muscle", status: "new", equipment: ["barbell"], minutes: 60 }, overrides });
  const sheet = render(h(ProgramSettingsSheet, { visible: true, program: engine.call("program.active", {}), onClose: () => {} }));
  expect(sheet.find("regenerate-btn")).toBeUndefined();
  const s = render(h(ProgramBuilderScreen, { edit: true }));
  s.press("builder-save");
  s.act(seen.confirms[0].onConfirm);
  expect(seen.calls.find((c) => c.method === "program.build")?.args.overrides).toEqual(overrides);
});

test("#13 a program with nothing to edit offers Change, not Edit", () => {
  withProgram();
  const s = render(h(TrainerScreen));
  s.press("trainer-menu");
  expect(s.find("trainer-edit")).toBeUndefined();
  expect(s.find("trainer-change")).toBeDefined();
});

test("#16 tapping a set metric opens it, it does not ask to delete it", () => {
  const m = engine.call("metric.create", { input: { name: "Grip", type: "text", scope: "set", unit: null } });
  const s = render(h(MetricsScreen));
  s.press(`metric-${m.id}`);
  expect(seen.confirms).toEqual([]);
  expect(s.byType("Dialog")).toEqual([]);
  expect(s.find("metric-delete")).toBeDefined();
});

test("#18 the check-in goes with a workout started from Plan, then is cleared", () => {
  engine.call("session.end", { sessionId: open()!.id });
  const t = render(h(TodayScreen));
  const readiness = t.all().find((n) => n.props.testID === "today-readiness");
  t.press(readiness);
  const def = engine.call("today.get", {}).readiness.find((d) => d.tracked && d.type !== "checkbox" && d.type !== "text")!;
  t.act(t.byType("Stepper")[0]!.props.onPlus);
  list().press(`routine-start-${firstRoutine().id}`);
  const start = seen.calls.find((c) => c.method === "session.startFromRoutine");
  expect(Object.keys(start?.args.conditionValues ?? {})).toEqual([def.metricId]);
  engine.call("session.end", { sessionId: open()!.id });
  list().press(`routine-start-${firstRoutine().id}`);
  expect(seen.calls.filter((c) => c.method === "session.startFromRoutine").at(-1)?.args.conditionValues).toBeUndefined();
});

const benchWithHistory = () => {
  const id = engine.call("exercise.list", { filter: {} }).map((e) => e.id)
    .find((x) => (engine.call("exercise.detail", { id: x })?.history.length ?? 0) > 0)!;
  return { id, view: engine.call("exercise.detail", { id })! };
};
/** The fixture has no records or verdicts, so add them on top of what it returns. */
const patch = (method: string, change: (out: any) => any) => {
  const real = engine.call.bind(engine);
  engine.call = ((m: any, a: any) => (m === method ? change(real(m, a)) : real(m, a))) as typeof engine.call;
};

test("a record row opens the workout that set it", () => {
  const { id, view } = benchWithHistory();
  const h0 = view.history[0]!;
  patch("exercise.detail", (d) => ({ ...d, records: [{ label: "Heaviest weight", value: "80 kg", at: h0.startedAt }] }));
  const s = render(h(ExerciseDetailScreen, { id }));
  s.press("record-0");
  expect(seen.pushed.at(-1)).toEqual({ pathname: "/history/[id]", params: { id: h0.sessionId } });
});

test("How sure is this? sits on the exercise page and explains the number", () => {
  const { id } = benchWithHistory();
  patch("progress.get", (p) => ({ ...p, lifts: [{ exerciseId: id, verdict: { word: "Going up", scorePct: 62, scoreLevel: "medium", scoreBasis: "4 workouts" } }] }));
  const s = render(h(ExerciseDetailScreen, { id }));
  s.press("confidence-open");
  expect(s.text()).toContain("62% confident");
});

test("the monthly banner opens the month it names", () => {
  patch("report.monthly", () => ({ sessions: 3 }));
  const d = new Date(2026, 11, 2);
  const s = render(h(ReportPromo, { now: d.getTime() }));
  s.press(s.all().find((n) => String(n.props.accessibilityLabel).includes("report is ready")));
  expect(seen.pushed.at(-1)).toEqual({ pathname: "/reports/monthly", params: { month: "2026-11" } });
});
