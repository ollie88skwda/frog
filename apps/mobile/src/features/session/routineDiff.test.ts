import { expect, test } from "bun:test";
import { beatText, compareToLast, structureInput, templateChanges } from "./routineDiff";

test("compareToLast copies web wording", () => {
  expect(compareToLast(105, 100, "kg").text).toBe("▲ +5 kg on last");
  expect(compareToLast(7, 8, "").text).toBe("▼ −1 on last");
  expect(compareToLast(8, 8, "").state).toBe("same");
  expect(compareToLast(8, null, "").text).toBe("no last data");
});

test("templateChanges: added, removed, reordered", () => {
  const ex = (id: string, name: string, orderIndex: number) => ({ id, exerciseName: name, orderIndex, sets: [] });
  const detail = { routine: { name: "R" }, exercises: [ex("a", "Squat", 0), ex("b", "Bench", 1), ex("c", "Row", 2)] } as never;
  const blk = (rid: string | null, name: string) => ({ routineExerciseId: rid, exercise: { id: name, name }, sets: [] }) as never;
  expect(templateChanges([blk("a", "Squat"), blk("b", "Bench"), blk("c", "Row")], detail)).toEqual([]);
  expect(templateChanges([blk("b", "Bench"), blk("a", "Squat"), blk(null, "Curl")], detail)).toEqual(["Added Curl", "Removed Row", "Changed the exercise order"]);
});

test("beatText: a lighter set with more reps does not beat last time", () => {
  expect(beatText([compareToLast(100, 170, "kg"), compareToLast(5, 3, "")])).toBeNull();
  expect(beatText([compareToLast(100, 100, "kg"), compareToLast(6, 5, "")])).toBe("▲ +1 on last time");
});

test("A4: saving a finished workout to its routine keeps rest, superset, rep class, warm-ups and rep ranges", () => {
  const t = (setNo: number, setType: string, targetRepsMax: number | null) => ({ setNo, setType, targetWeightKg: 60, targetReps: 5, targetRepsMax, targetDurationSec: null, targetDistanceM: null, targetRirMin: 1, targetRirMax: 2, laterality: null });
  const detail = { routine: { name: "R", folderId: "f", description: "d" }, exercises: [{ id: "a", exerciseName: "Squat", orderIndex: 0, supersetGroup: 1, restSec: 150, note: "low bar", repClass: "main", sets: [t(0, "warmup", null), t(1, "normal", 8)] }] } as never;
  const s = (setNo: number, setType: string) => ({ id: `s${setNo}`, setNo, setType, side: null, weightKg: 100, reps: 6, durationSec: null, distanceM: null });
  const blocks = [{ routineExerciseId: "a", exercise: { id: "sq", name: "Squat" }, sets: [s(0, "normal")] }] as never;
  expect(templateChanges(blocks, detail)).toEqual([]);
  const e = structureInput(blocks, detail).exercises[0]!;
  expect(e).toMatchObject({ restSec: 150, supersetGroup: 1, note: "low bar", repClass: "main" });
  expect(e.sets.map((x) => [x.setNo, x.setType, x.targetReps, x.targetRepsMax])).toEqual([[0, "warmup", 5, null], [1, "normal", 5, 8]]);
});

test("N2: saving to the routine keeps every planned set that was not logged", () => {
  const t = (setNo: number, kg: number, extra = {}) => ({ setNo, setType: "normal", targetWeightKg: kg, targetReps: 5, targetRepsMax: null, targetDurationSec: null, targetDistanceM: null, targetRirMin: 1, targetRirMax: 3, laterality: null, ...extra });
  const ex = (id: string, n: number, i: number) => ({ id, exerciseId: `x-${id}`, exerciseName: id, orderIndex: i, supersetGroup: null, restSec: 90, note: null, repClass: null, sets: Array.from({ length: n }, (_, k) => t(k, 60 + k)) });
  const detail = { routine: { name: "R", folderId: null, description: null }, exercises: [ex("bench", 4, 0), ex("row", 3, 1), ex("curl", 2, 2), ex("fly", 2, 3)] } as never;
  const log = (setNo: number, side: string | null = null) => ({ id: `${setNo}${side}`, setNo, setType: "normal", side, weightKg: 100, reps: 6, durationSec: null, distanceM: null });
  const blk = (rid: string | null, name: string, sets: unknown[]) => ({ routineExerciseId: rid, exercise: { id: `x-${name}`, name }, sets });
  // bench partly done, row untouched, curl done with an extra set, fly removed, press added
  const out = structureInput([blk("bench", "bench", [log(0)]), blk("row", "row", []), blk("curl", "curl", [log(0), log(1), log(2)]), blk(null, "press", [log(0)])] as never, detail).exercises;
  expect(out.map((e) => [e.exerciseId, e.sets.map((x) => x.targetWeightKg)])).toEqual([["x-bench", [100, 61, 62, 63]], ["x-row", [60, 61, 62]], ["x-curl", [100, 100, 100]], ["x-press", [100]]]);
  expect(out[0]!.sets.map((x) => x.setNo)).toEqual([0, 1, 2, 3]);
  expect(out[1]!.sets[2]).toMatchObject({ targetReps: 5, targetRirMin: 1, targetRirMax: 3 });
  // a different lift in the same slot keeps the plan but not the old lift's weight; one logged side is still per side
  const swap = structureInput([blk("bench", "dips", [log(0, "left")])] as never, detail).exercises[0]!;
  expect(swap.sets.map((x) => x.targetWeightKg)).toEqual([100, null, null, null]);
  expect(swap.sets[0]!.laterality).toBe("unilateral");
});

test("M4: a swapped lift is named, a private copy of the same lift is not a swap", () => {
  const detail = { routine: { name: "R" }, exercises: [{ id: "a", exerciseId: "sq", exerciseName: "Squat", orderIndex: 0, sets: [] }] } as never;
  const blk = (id: string, name: string) => [{ routineExerciseId: "a", exercise: { id, name }, sets: [] }] as never;
  expect(templateChanges(blk("lp", "Leg Press"), detail)).toEqual(["Swapped Squat for Leg Press"]);
  expect(templateChanges(blk("sq-copy", "Squat"), detail)).toEqual([]);
});
