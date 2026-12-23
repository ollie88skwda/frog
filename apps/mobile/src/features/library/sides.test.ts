// "One side at a time" rewrites logged sets for good, so it asks first: exercise page, workout, exercise editor.
import { beforeEach, expect, test } from "bun:test";
import { engine, render, reset, seen } from "../plan/testkit.test-support";

const { ExerciseDetailScreen } = await import("./ExerciseDetail");
const { ExerciseEditorScreen } = await import("./ExerciseEditor");
const { MoreSettingsSheet } = await import("../session/ExerciseMenuSheet");
const { askBeforeSplit, changeWorkoutSides } = await import("./sides");

beforeEach(reset);

const call = ((method: string, args: object) => {
  seen.calls.push({ method, args });
  return engine.call(method as never, args as never);
}) as unknown as Parameters<typeof askBeforeSplit>[0];
const writes = () =>
  seen.calls
    .filter((c) => /^exercise\.(update|fork)$/.test(c.method))
    .map((c) => c.method);
const sidesOf = (id: string) =>
  engine.call("exercise.get", { id })?.laterality ?? "bilateral";
const mine = () =>
  engine.call("exercise.create", { input: { name: "My press" } }).id;
const builtIn = () =>
  engine.call("exercise.list", { filter: {} }).find((e) => !e.isCustom)!.id;
/** Puts the exercise in the open workout, with one logged set when asked. */
const workout = () =>
  engine.call("session.get", {
    sessionId: engine.call("session.active", {})!.id,
  })!;
const inWorkout = (exerciseId: string, logged: boolean) => {
  if (!engine.call("session.active", {}))
    engine.call("session.start", { title: "Push" });
  const id = engine.call("session.addExercise", {
    sessionId: engine.call("session.active", {})!.id,
    exerciseId,
  });
  if (logged)
    engine.call("set.log", {
      sessionExerciseId: id,
      id: `set-${exerciseId}`,
      setNo: 0,
      set: { reps: 8, weightKg: 50 },
    } as never);
  const block = () => workout().blocks.find((b) => b.id === id)!;
  return block;
};

type Place = {
  pick: (v: "one" | "both") => void;
  shown: () => "one" | "both";
  save: () => void;
  confirm: () => void;
};
const segmented = (s: ReturnType<typeof render>) =>
  s.all().find((n) => n.props.prefix === "exercise-sides")!;
const places: Record<
  string,
  (id: string, block: ReturnType<typeof inWorkout>) => Place
> = {
  "exercise page": (id) => {
    const s = render(() => ({ type: ExerciseDetailScreen, props: { id } }));
    s.press("exercise-more");
    return {
      pick: (v) =>
        s.act(() =>
          segmented(s).props.onChange(v === "one" ? "unilateral" : "bilateral"),
        ),
      shown: () => (segmented(s).props.value === "unilateral" ? "one" : "both"),
      confirm: () => s.act(() => seen.confirms[0].onConfirm()),
      save: () => {},
    };
  },
  workout: (_id, block) => {
    const s = render(() => ({
      type: MoreSettingsSheet,
      props: {
        visible: true,
        block: block(),
        view: workout(),
        onSides: (one: boolean) =>
          changeWorkoutSides(
            call,
            block(),
            one ? "unilateral" : "bilateral",
            (e) => {
              throw e;
            },
          ),
      },
    }));
    const chip = (label: string) => s.byLabel(label)!;
    return {
      pick: (v) =>
        s.press(chip(v === "one" ? "One side at a time" : "Both together")),
      shown: () => (chip("One side at a time").props.selected ? "one" : "both"),
      confirm: () => s.act(() => seen.confirms[0].onConfirm()),
      save: () => {},
    };
  },
  editor: (id) => {
    const s = render(() => ({ type: ExerciseEditorScreen, props: { id } }));
    return {
      pick: (v) => s.act(() => segmented(s).props.onChange(v)),
      shown: () => segmented(s).props.value,
      confirm: () => s.act(() => seen.confirms[0].onConfirm()),
      save: () => s.press("exercise-save"),
    };
  },
};

for (const [name, open] of Object.entries(places)) {
  test(`${name}: asks before splitting logged sets, and Cancel changes nothing`, () => {
    const id = mine();
    const p = open(id, inWorkout(id, true));
    p.pick("one");
    expect(seen.confirms).toHaveLength(1);
    expect(seen.confirms[0].message).toContain("a left set and a right set");
    expect(seen.confirms[0].message).toContain("doesn't undo it");
    // Cancel: nothing else runs
    expect(writes()).toEqual([]);
    expect(p.shown()).toBe("both");
    expect(sidesOf(id)).toBe("bilateral");
  });

  test(`${name}: goes ahead once confirmed, and switching back does not ask`, () => {
    const id = mine();
    const block = inWorkout(id, true);
    const p = open(id, block);
    p.pick("one");
    p.confirm();
    expect(p.shown()).toBe("one");
    p.save();
    expect(sidesOf(id)).toBe("unilateral");
    const again = open(id, block);
    expect(again.shown()).toBe("one");
    again.pick("both");
    again.save();
    expect(sidesOf(id)).toBe("bilateral");
    expect(seen.confirms).toHaveLength(1);
  });

  test(`${name}: no question when nothing is logged`, () => {
    const id = mine();
    const p = open(id, inWorkout(id, false));
    p.pick("one");
    p.save();
    expect(seen.confirms).toEqual([]);
    expect(sidesOf(id)).toBe("unilateral");
  });
}

for (const name of ["exercise page", "workout"])
  test(`${name}: a built-in gets a copy without a question`, () => {
    const id = builtIn();
    places[name]!(id, inWorkout(id, true)).pick("one");
    expect(seen.confirms).toEqual([]);
    expect(writes().at(-1)).toBe("exercise.fork");
    expect(sidesOf(id)).toBe("bilateral");
  });

test("asks when it can't tell whether sets are logged", () => {
  let went = false;
  const broken = (() => {
    throw new Error("no answer");
  }) as unknown as typeof call;
  askBeforeSplit(broken, "x", "unilateral", () => (went = true));
  expect(seen.confirms).toHaveLength(1);
  expect(went).toBe(false);
  // switching back never asks
  askBeforeSplit(broken, "x", "bilateral", () => (went = true));
  expect(seen.confirms).toHaveLength(1);
  expect(went).toBe(true);
});
