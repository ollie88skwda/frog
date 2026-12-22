import { expect, test } from "bun:test";
import { beatText, compareToLast, templateChanges } from "./routineDiff";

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
