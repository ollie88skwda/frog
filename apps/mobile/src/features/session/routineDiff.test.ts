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

test("F3: a swap after logged sets replaces the lift in the routine and keeps every planned set", () => {
  const t = (setNo: number) => ({ setNo, setType: "normal", targetWeightKg: 100, targetReps: 5 + setNo, targetRepsMax: null, targetDurationSec: null, targetDistanceM: null, targetRirMin: 1, targetRirMax: 2, laterality: null });
  const detail = { routine: { name: "R", folderId: null, description: null }, exercises: [
    { id: "a", exerciseId: "bench", exerciseName: "Bench Press", orderIndex: 0, supersetGroup: 1, restSec: 90, note: null, repClass: null, sets: [0, 1, 2, 3].map(t) },
    { id: "b", exerciseId: "row", exerciseName: "Row", orderIndex: 1, supersetGroup: 1, restSec: 90, note: null, repClass: null, sets: [t(0)] },
  ] } as never;
  const s = (setNo: number, weightKg: number) => ({ id: `${weightKg}-${setNo}`, setNo, setType: "normal", side: null, weightKg, reps: 6, durationSec: null, distanceM: null });
  const row = { routineExerciseId: "b", exercise: { id: "row", name: "Row" }, sets: [] };
  const old = { routineExerciseId: "a", exercise: { id: "bench", name: "Bench Press" }, sets: [s(0, 100), s(1, 100), s(2, 100)] };
  const now = (sets: object[]) => [old, { routineExerciseId: "a", exercise: { id: "db", name: "Dumbbell Press" }, sets }, row] as never;
  expect(templateChanges(now([s(0, 30)]), detail)).toEqual(["Swapped Bench Press for Dumbbell Press"]);
  const x = structureInput(now([s(0, 30)]), detail).exercises;
  expect(x.map((e) => [e.exerciseId, e.supersetGroup, e.orderIndex])).toEqual([["db", 1, 0], ["row", 1, 1]]);
  expect(x[0]!.sets.map((k) => [k.setNo, k.targetReps, k.targetWeightKg])).toEqual([[0, 6, 30], [1, 6, null], [2, 7, null], [3, 8, null]]);
  expect(structureInput(now([]), detail).exercises[0]!.sets.map((k) => k.targetWeightKg)).toEqual([null, null, null, null]);
  // the old lift's sets do not count: 3 done with it and 2 with the new one is still the 4 planned
  expect(templateChanges(now([s(0, 30), s(1, 30)]), detail)).toEqual(["Swapped Bench Press for Dumbbell Press"]);
  expect(structureInput(now([s(0, 30), s(1, 30)]), detail).exercises[0]!.sets).toHaveLength(4);
});

test("H1/L2: warm-ups never land in the routine, swaps back keep their places, numbering from 0 or 1", () => {
  for (const first of [0, 1]) {
    const t = (i: number, setType: string, kg: number) => ({ setNo: first + i, setType, targetWeightKg: kg, targetReps: 5, targetRepsMax: null, targetDurationSec: null, targetDistanceM: null, targetRirMin: 1, targetRirMax: 2, laterality: null });
    const detail = { routine: { name: "R", folderId: null, description: null }, exercises: [{ id: "a", exerciseId: "bench", exerciseName: "Bench", orderIndex: 0, supersetGroup: null, restSec: 90, note: null, repClass: null, sets: [t(0, "warmup", 40), ...[1, 2, 3, 4].map((i) => t(i, "normal", 95))] }] } as never;
    const s = (setNo: number, setType: string, weightKg: number) => ({ id: `${weightKg}-${setNo}`, setNo, setType, side: null, weightKg, reps: 6, durationSec: null, distanceM: null });
    const b = (id: string, sets: object[]) => ({ routineExerciseId: "a", exercise: { id, name: id === "bench" ? "Bench" : "Dips" }, sets });
    const kg = (blocks: object[]) => structureInput(blocks as never, detail).exercises[0]!.sets.map((x) => [x.setNo - first, x.targetWeightKg]);
    const warm = [s(0, "warmup", 20), s(1, "warmup", 60)];
    expect(kg([b("bench", [...warm, s(2, "normal", 100)])])).toEqual([[0, 40], [1, 100], [2, 95], [3, 95], [4, 95]]);
    expect(kg([b("bench", [...warm, s(2, "normal", 100)]), b("dips", [s(0, "warmup", 10), s(1, "normal", 30)]), b("bench", [s(0, "normal", 105)])])).toEqual([[0, 40], [1, 100], [2, 95], [3, 105], [4, 95]]);
    expect(kg([b("bench", [...warm, s(2, "normal", 100)]), b("dips", [s(0, "normal", 30)])])).toEqual([[0, null], [1, 30], [2, null], [3, null], [4, null]]);
  }
});

/** One planned lift; `blocks` = [lift, sets logged] in order. */
const slot = (planned: number, ...blocks: [string, number][]) => {
  const t = (setNo: number) => ({ setNo, setType: "normal", targetWeightKg: 80, targetReps: 5, targetRepsMax: null, targetDurationSec: null, targetDistanceM: null, targetRirMin: null, targetRirMax: null, laterality: null });
  const detail = { routine: { name: "R", folderId: null, description: null }, exercises: [{ id: "a", exerciseId: "bench", exerciseName: "bench", orderIndex: 0, supersetGroup: null, restSec: 90, note: null, repClass: null, sets: Array.from({ length: planned }, (_, i) => t(i)) }] } as never;
  const set = (setNo: number) => ({ id: `s${setNo}`, setNo, setType: "normal", side: null, weightKg: 30, reps: 6, durationSec: null, distanceM: null });
  const bs = blocks.map(([name, n]) => ({ routineExerciseId: "a", exercise: { id: name, name }, sets: Array.from({ length: n }, (_, i) => set(i)) })) as never;
  return { says: templateChanges(bs, detail), saves: structureInput(bs, detail).exercises.map((e) => [e.exerciseId, e.sets.length, e.sets.map((x) => x.setNo).join("")]) };
};

test("a swap never adds the old lift's sets to the routine", () => {
  expect(slot(4, ["bench", 4], ["plank", 2])).toEqual({ says: ["Swapped bench for plank"], saves: [["plank", 4, "0123"]] });
  expect(slot(4, ["bench", 1], ["plank", 5])).toEqual({ says: ["Swapped bench for plank", "plank: 5 sets instead of 4"], saves: [["plank", 5, "01234"]] });
  // back to the first lift: only its own five sets count
  expect(slot(4, ["bench", 4], ["plank", 2], ["bench", 1])).toEqual({ says: ["bench: 5 sets instead of 4"], saves: [["bench", 5, "01234"]] });
  expect(slot(4, ["bench", 6])).toEqual({ says: ["bench: 6 sets instead of 4"], saves: [["bench", 6, "012345"]] });
});

test("a routine exercise with no sets can be swapped and saved", () => {
  expect(slot(0, ["bench", 2], ["plank", 1])).toEqual({ says: ["Swapped bench for plank", "plank: 1 set instead of 0"], saves: [["plank", 1, "0"]] });
  expect(slot(0, ["bench", 2], ["plank", 0])).toEqual({ says: ["Swapped bench for plank"], saves: [["plank", 0, ""]] });
});
