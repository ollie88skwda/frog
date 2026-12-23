// A4: opening a routine and saving it must not lose anything the editor does not show.
import { expect, mock, test } from "bun:test";

mock.module("../../engine", () => ({ useEngine: () => ({}) }));
const { draftFromDetail, newSet, suggestName, toInput } = await import(
  "./draft"
);

const set = (id: string, setNo: number, x: object = {}) => ({
  id,
  routineExerciseId: "re",
  setNo,
  setType: "normal",
  targetWeightKg: 61.235,
  targetReps: 5,
  targetRepsMax: 8,
  targetDurationSec: null,
  targetDistanceM: null,
  targetRirMin: 1,
  targetRirMax: 2,
  laterality: null,
  ...x,
});
// biome-ignore lint/suspicious/noExplicitAny: a stored routine with every column filled
const detail = (sets: any[], type = "weight_reps"): any => ({
  routine: { id: "r", name: "Upper A", folderId: "f", description: "Mondays" },
  exercises: [
    {
      id: "re",
      exerciseId: "bench",
      exerciseName: "Bench",
      exerciseType: type,
      orderIndex: 0,
      supersetGroup: 2,
      restSec: 180,
      note: "pause",
      repClass: "main",
      sets,
    },
  ],
});
// biome-ignore lint/suspicious/noExplicitAny: test data
const open = (d: any, u: "kg" | "lb", type = "weight_reps") =>
  draftFromDetail(d, u, () => ({
    type,
    isCustom: false,
    machineId: null,
    machineName: null,
    lat: "bilateral",
  }));
// biome-ignore lint/suspicious/noExplicitAny: test data
const save = (d: any, u: "kg" | "lb", exs = open(d, u)) =>
  toInput(d.routine.name, d.routine.folderId, d.routine.description, exs, u);
const strip = ({
  id: _id,
  routineExerciseId: _re,
  ...x
}: Record<string, unknown>) => x;

for (const u of ["kg", "lb"] as const) {
  test(`open and save with no edits writes back every stored field (${u})`, () => {
    const d = detail([
      set("a", 0, { setType: "warmup", targetWeightKg: 20.4 }),
      set("b", 1),
      set("c", 2, {
        laterality: "unilateral",
        targetRirMin: 3,
        targetRirMax: 1,
      }),
    ]);
    const out = save(d, u);
    const {
      id: _i,
      exerciseName: _n,
      exerciseType: _t,
      sets,
      ...ex
    } = d.exercises[0];
    expect(out).toEqual({
      name: "Upper A",
      folderId: "f",
      description: "Mondays",
      exercises: [{ ...ex, sets: sets.map(strip) }],
    } as never);
  });
}
test("stored numbering that starts at 1 stays", () => {
  expect(
    save(detail([set("a", 1), set("b", 2)]), "kg").exercises[0]!.sets.map(
      (s) => s.setNo,
    ),
  ).toEqual([1, 2]);
});
test("an edited field saves what was typed, the fields beside it stay as stored", () => {
  const d = detail([set("a", 0)]);
  const exs = open(d, "lb");
  exs[0]!.sets[0]!.weight = "140";
  exs[0]!.sets.push(newSet({ weight: "100", reps: "5" }, "bilateral"));
  const e = save(d, "lb", exs).exercises[0]!;
  expect(e.sets[0]).toMatchObject({
    targetWeightKg: 63.503,
    targetReps: 5,
    targetRepsMax: 8,
    targetRirMax: 2,
  });
  expect(e.sets[1]).toMatchObject({ setNo: 1, targetWeightKg: 45.359 });
  expect(e).toMatchObject({ restSec: 180, supersetGroup: 2, repClass: "main" });
});
test("an unnamed routine is named after its lifts", () => {
  const n = (...names: string[]) =>
    suggestName(names.map((name) => ({ name })));
  expect([
    n("Squat"),
    n("Squat", "Row"),
    n("Squat", "Row", "Dip", "Curl"),
    n(),
  ]).toEqual([
    "Squat",
    "Squat and Row",
    "Squat, Row and 2 more",
    "New routine",
  ]);
});
