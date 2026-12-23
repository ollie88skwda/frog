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
const { HistoryScreen } = await import("../history/HistoryScreen");
const { Readiness } = await import("../today/Readiness");
const { checkin, setCheckin } = await import("../today/checkin");
const { ReportPromo } = await import("../today/Extras");

beforeEach(reset);
const h =
  (type: unknown, props: object = {}) =>
  () =>
    ({ type, props }) as never;
const open = () => engine.call("session.active", {});
const firstRoutine = () => engine.call("routine.list", {})[0]!.routine;
const list = () =>
  render(
    h(RoutinesList, {
      more: false,
      onCloseMore: () => {},
      reorder: false,
      onReorder: () => {},
    }),
  );
const withProgram = (config: Record<string, unknown> = {}) => {
  const folder = engine.call("routine.createFolder", { name: "My folder" });
  engine.call("routine.move", {
    routineId: firstRoutine().id,
    folderId: folder.id,
  });
  return engine.call("program.create", {
    source: "library",
    folderId: folder.id,
    config: config as never,
  });
};

test("#1 Start never opens a second workout", () => {
  const before = open()!.id;
  const s = list();
  s.press(`routine-start-${firstRoutine().id}`);
  expect(open()!.id).toBe(before); // the engine refused the start
  expect(seen.pushed).toEqual([]);
  expect(seen.alerts[0]?.title).toBe("You have a workout open");
  expect(seen.alerts[0]?.buttons.map((b) => b.text)).toEqual([
    "Cancel",
    "Continue it",
  ]);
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
    return m === "today.get"
      ? { ...(r as object), routines: [], activeSession: null }
      : r;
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
  const menu = s
    .all()
    .find((n) => n.props.testID?.startsWith("trainer-ex-menu-"));
  s.press(menu);
  s.press("trainer-ex-exclude");
  expect(seen.calls.filter((c) => c.method === "routine.update")).toEqual([]);
  expect(s.text()).toContain("Keep it here");
});

test("undoing Don't recommend again also drops the question that followed it", () => {
  withProgram();
  const s = render(h(TrainerScreen));
  s.press(s.all().find((n) => n.props.testID?.startsWith("trainer-ex-menu-")));
  s.press("trainer-ex-exclude");
  s.act(seen.toasts.at(-1)!.undo!);
  expect(s.text()).not.toContain("Keep it here");
  expect(
    seen.calls
      .filter((c) => c.method === "exercise.setExcluded")
      .map((c) => c.args.excluded),
  ).toEqual([true, false]);
});

test("the raise preview numbers working sets only", () => {
  withProgram();
  const real = engine.call.bind(engine);
  const r = real("trainer.get", {})!.routines[0]!;
  const ex = r.exercises[0]!;
  engine.call = ((m: string, a: never) => {
    const v = real(m as never, a) as never as Record<string, unknown>;
    if (m === "trainer.get")
      return {
        ...v,
        routines: [
          {
            ...r,
            canProgress: true,
            exercises: [
              { ...ex, advance: true, nextWeightKg: [null, 102.5, 102.5] },
            ],
          },
        ],
        next: null,
      };
    if (m === "routine.detail")
      return {
        ...v,
        exercises: [
          {
            id: ex.routineExerciseId,
            sets: ["warmup", "normal", "normal"].map((setType) => ({
              setType,
              targetWeightKg: 100,
            })),
          },
        ],
      };
    return v;
  }) as never;
  const s = render(h(TrainerScreen));
  s.press(`trainer-more-${r.routineId}`);
  s.press(`apply-progression-${r.routineId}`);
  expect(s.text()).toMatch(/set 1: 100.*set 2: 100/s);
  expect(s.text()).not.toContain("set 3");
});

test("#11 rebuilding keeps the saved swaps and set edits, and settings never rebuild", () => {
  const overrides = [{ slot: "1a", sets: 5 }];
  withProgram({
    templateId: "frog-default",
    answers: {
      schedule: { kind: "interval", everyDays: 2 },
      goal: "muscle",
      status: "new",
      equipment: ["barbell"],
      minutes: 60,
    },
    overrides,
  });
  const sheet = render(
    h(ProgramSettingsSheet, {
      visible: true,
      program: engine.call("program.active", {}),
      onClose: () => {},
    }),
  );
  expect(sheet.find("regenerate-btn")).toBeUndefined();
  const s = render(h(ProgramBuilderScreen, { edit: true }));
  s.press("builder-save");
  s.act(seen.confirms[0].onConfirm);
  expect(
    seen.calls.find((c) => c.method === "program.build")?.args.overrides,
  ).toEqual(overrides);
});

test("#13 a program with nothing to edit offers Change, not Edit", () => {
  withProgram();
  const s = render(h(TrainerScreen));
  s.press("trainer-menu");
  expect(s.find("trainer-edit")).toBeUndefined();
  expect(s.find("trainer-change")).toBeDefined();
});

test("#16 tapping a set metric opens it, it does not ask to delete it", () => {
  const m = engine.call("metric.create", {
    input: { name: "Grip", type: "text", scope: "set", unit: null },
  });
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
  const def = engine
    .call("today.get", {})
    .readiness.find(
      (d) => d.tracked && d.type !== "checkbox" && d.type !== "text",
    )!;
  t.act(t.byType("Stepper")[0]!.props.onPlus);
  list().press(`routine-start-${firstRoutine().id}`);
  const start = seen.calls.find((c) => c.method === "session.startFromRoutine");
  expect(Object.keys(start?.args.conditionValues ?? {})).toEqual([
    def.metricId,
  ]);
  engine.call("session.end", { sessionId: open()!.id });
  list().press(`routine-start-${firstRoutine().id}`);
  expect(
    seen.calls.filter((c) => c.method === "session.startFromRoutine").at(-1)
      ?.args.conditionValues,
  ).toBeUndefined();
});

const benchWithHistory = () => {
  const id = engine
    .call("exercise.list", { filter: {} })
    .map((e) => e.id)
    .find(
      (x) =>
        (engine.call("exercise.detail", { id: x })?.history.length ?? 0) > 0,
    )!;
  return { id, view: engine.call("exercise.detail", { id })! };
};
/** The fixture has no records or verdicts, so add them on top of what it returns. */
// biome-ignore lint/suspicious/noExplicitAny: a test double over every engine method
type Any = any;
const patch = (method: string, change: (out: Any) => Any) => {
  const real = engine.call.bind(engine);
  engine.call = ((m: Any, a: Any) =>
    m === method ? change(real(m, a)) : real(m, a)) as typeof engine.call;
};

test("a record row opens the workout that set it", () => {
  const { id, view } = benchWithHistory();
  const h0 = view.history[0]!;
  patch("exercise.detail", (d) => ({
    ...d,
    records: [{ label: "Heaviest weight", value: "80 kg", at: h0.startedAt }],
  }));
  const s = render(h(ExerciseDetailScreen, { id }));
  s.press("record-0");
  expect(seen.pushed.at(-1)).toEqual({
    pathname: "/history/[id]",
    params: { id: h0.sessionId },
  });
});

test("How sure is this? sits on the exercise page and explains the number", () => {
  const { id } = benchWithHistory();
  patch("progress.get", (p) => ({
    ...p,
    lifts: [
      {
        exerciseId: id,
        verdict: {
          word: "Going up",
          scorePct: 62,
          scoreLevel: "medium",
          scoreBasis: "4 workouts",
        },
      },
    ],
  }));
  const s = render(h(ExerciseDetailScreen, { id }));
  s.press("confidence-open");
  expect(s.text()).toContain("62% confident");
});

test("the monthly banner opens the month it names", () => {
  patch("report.monthly", () => ({ sessions: 3 }));
  const d = new Date(2026, 11, 2);
  const s = render(h(ReportPromo, { now: d.getTime() }));
  s.press(
    s
      .all()
      .find((n) =>
        String(n.props.accessibilityLabel).includes("report is ready"),
      ),
  );
  expect(seen.pushed.at(-1)).toEqual({
    pathname: "/reports/monthly",
    params: { month: "2026-11" },
  });
});

test("sides on the exercise page: your own is changed, a built-in gets a private copy", () => {
  const seed = engine
    .call("exercise.list", { filter: {} })
    .find((e) => !e.isCustom)!;
  const mine = engine.call("exercise.create", { input: { name: "My press" } });
  for (const id of [seed.id, mine.id]) {
    const s = render(h(ExerciseDetailScreen, { id }));
    s.press("exercise-more");
    const pick =
      s.find("exercise-sides") ??
      s.all().find((n) => n.props.prefix === "exercise-sides")!;
    s.act(() => pick.props.onChange("unilateral"));
  }
  expect(
    seen.calls.filter((c) => /^exercise\.(update|fork)$/.test(c.method)),
  ).toEqual([
    {
      method: "exercise.fork",
      args: { id: seed.id, patch: { laterality: "unilateral" } },
    },
    {
      method: "exercise.update",
      args: { id: mine.id, patch: { laterality: "unilateral" } },
    },
  ]);
});

test("clearing the check-in can be undone, and keeps what was typed since", () => {
  const defs = engine.call("today.get", {}).readiness;
  const [a, b] = defs.filter((d) => d.tracked);
  setCheckin({ [a!.metricId]: 7 });
  const s = render(
    () =>
      ({
        type: Readiness,
        props: { defs, values: checkin(), onChange: setCheckin },
      }) as never,
  );
  s.press("today-readiness");
  s.press("readiness-clear");
  expect(checkin()).toEqual({});
  setCheckin({ [b!.metricId]: 3 });
  s.act(seen.toasts.at(-1)!.undo!);
  expect(checkin()).toEqual({ [a!.metricId]: 7, [b!.metricId]: 3 });
  setCheckin({});
});

test("History keeps Import at the top when there are workouts", () => {
  const s = render(h(HistoryScreen));
  const ids = s.all().map((n) => n.props.testID as string | undefined);
  const row = ids.findIndex((x) => x?.startsWith("history-row-"));
  expect(row).toBeGreaterThan(0);
  expect(ids.indexOf("import-workouts-link")).toBeGreaterThanOrEqual(0);
  expect(ids.indexOf("import-workouts-link")).toBeLessThan(row);
});
