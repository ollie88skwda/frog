// Pure helpers: how a finished session differs from its routine (web "Save these changes to the routine?"),
// and the web "beat last time" comparison. Copy matches apps/web screens/session.tsx + lib/spotlight.ts.
import type { NewRoutineInput, RoutineDetail, SessionBlockView } from "../../engine/types";
import { groupSets } from "./model";

export type Comparison = { text: string; state: "same" | "up" | "down" | "none" };

export function compareToLast(current: number | null, last: number | null, unitTxt: string): Comparison {
  if (last == null) return { text: "no last data", state: "none" };
  if (current == null) return { text: "same as last", state: "none" };
  if (current === last) return { text: "same as last", state: "same" };
  const delta = Math.round((current - last) * 10) / 10;
  const suffix = unitTxt ? ` ${unitTxt}` : "";
  return delta > 0 ? { text: `▲ +${Math.abs(delta)}${suffix} on last`, state: "up" } : { text: `▼ −${Math.abs(delta)}${suffix} on last`, state: "down" };
}

/** "Beat last time" only when something went up and nothing went down: more reps at a lighter weight is not a win. */
export function beatText(parts: Comparison[]): string | null {
  const up = parts.filter((x) => x.state === "up");
  return up.length && !parts.some((x) => x.state === "down") ? `${up.map((x) => x.text).join(" · ")} · beat last time` : null;
}

const working = (b: SessionBlockView) => groupSets(b.sets).filter((g) => !g.warm);

export function templateChanges(blocks: SessionBlockView[], detail: RoutineDetail | null): string[] {
  if (!detail) return [];
  const out: string[] = [];
  const byId = new Map(detail.exercises.map((e) => [e.id, e]));
  for (const b of blocks) if (!b.routineExerciseId || !byId.has(b.routineExerciseId)) out.push(`Added ${b.exercise.name}`);
  const present = new Set(blocks.map((b) => b.routineExerciseId).filter(Boolean));
  for (const e of detail.exercises) if (!present.has(e.id)) out.push(`Removed ${e.exerciseName}`);
  const kept = blocks.map((b) => b.routineExerciseId).filter((id): id is string => id != null && byId.has(id));
  const planned = [...detail.exercises].sort((x, y) => x.orderIndex - y.orderIndex).map((e) => e.id).filter((id) => kept.includes(id));
  if (kept.some((id, i) => id !== planned[i])) out.push("Changed the exercise order");
  for (const b of blocks) {
    const t = b.routineExerciseId ? byId.get(b.routineExerciseId) : undefined;
    if (!t) continue;
    const groups = working(b);
    const targets = t.sets.filter((s) => s.setType !== "warmup");
    if (groups.length > targets.length) out.push(`${b.exercise.name}: ${groups.length} sets instead of ${targets.length}`);
    const switched = groups.some((g, i) => targets[i] != null && (targets[i]!.laterality === "unilateral") !== (g.sets.length === 2));
    if (switched) out.push(`${b.exercise.name}: ${groups.some((g) => g.sets.length === 2) ? "per side" : "both sides"}`);
  }
  return out;
}

/** The routine as this workout changed it. Everything the workout does not say (rest, notes, warm-ups, rep ranges) is carried over. */
export function structureInput(blocks: SessionBlockView[], detail: RoutineDetail): NewRoutineInput {
  const byId = new Map(detail.exercises.map((e) => [e.id, e]));
  return {
    name: detail.routine.name, folderId: detail.routine.folderId, description: detail.routine.description,
    exercises: blocks.map((b, i) => {
      const t = b.routineExerciseId ? byId.get(b.routineExerciseId) : undefined;
      const warm = (t?.sets ?? []).filter((s) => s.setType === "warmup");
      const targets = (t?.sets ?? []).filter((s) => s.setType !== "warmup");
      return {
        exerciseId: b.exercise.id, orderIndex: i, supersetGroup: t?.supersetGroup ?? null, restSec: t?.restSec ?? null, note: t?.note ?? null, repClass: t?.repClass ?? null,
        sets: [...warm.map((s, n) => ({
          setNo: n, setType: s.setType, targetWeightKg: s.targetWeightKg, targetReps: s.targetReps, targetRepsMax: s.targetRepsMax, targetDurationSec: s.targetDurationSec,
          targetDistanceM: s.targetDistanceM, targetRirMin: s.targetRirMin, targetRirMax: s.targetRirMax, laterality: s.laterality,
        })), ...working(b).map((g, si) => {
          const s = g.sets[0]!;
          const ts = targets[si];
          const range = ts?.targetRepsMax != null; // a rep range is a plan, one day's reps don't replace it
          return {
            setNo: warm.length + si, setType: s.setType, targetWeightKg: s.weightKg, targetReps: range ? ts.targetReps : s.reps, targetRepsMax: range ? ts.targetRepsMax : null,
            targetDurationSec: s.durationSec, targetDistanceM: s.distanceM, laterality: g.sets.length === 2 ? "unilateral" as const : "bilateral" as const,
            targetRirMin: ts?.targetRirMin ?? null, targetRirMax: ts?.targetRirMax ?? null,
          };
        })],
      };
    }),
  };
}
