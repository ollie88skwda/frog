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
  expect(beatText([compareToLast(100, 100, "kg"), compareToLast(6, 5, "")])).toBe("▲ +1 on last · beat last time");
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
