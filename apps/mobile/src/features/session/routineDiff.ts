// Pure helpers: how a finished session differs from its routine (web "Save these changes to the routine?"),
// and the web "beat last time" comparison. Copy matches apps/web screens/session.tsx + lib/spotlight.ts.
import type { NewRoutineInput, RoutineDetail, RoutineSetInput, SessionBlockView } from "../../engine/types";
import { groupSets, type SetGroup } from "./model";

export type Comparison = { text: string; state: "same" | "up" | "down" | "none" };

export function compareToLast(current: number | null, last: number | null, unitTxt: string): Comparison {
  if (last == null) return { text: "no last data", state: "none" };
  if (current == null) return { text: "same as last", state: "none" };
  if (current === last) return { text: "same as last", state: "same" };
  const delta = Math.round((current - last) * 10) / 10;
  const suffix = unitTxt ? ` ${unitTxt}` : "";
  return delta > 0 ? { text: `▲ +${Math.abs(delta)}${suffix} on last`, state: "up" } : { text: `▼ −${Math.abs(delta)}${suffix} on last`, state: "down" };
}

/** "+5 kg on last time", only when something went up and nothing went down: more reps at a lighter weight is not a win. */
export function beatText(parts: Comparison[]): string | null {
  const up = parts.filter((x) => x.state === "up");
  return up.length && !parts.some((x) => x.state === "down") ? `▲ ${up.map((x) => x.text.replace("▲ ", "").replace(" on last", "")).join(" and ")} on last time` : null;
}

const working = (b: SessionBlockView) => groupSets(b.sets).filter((g) => !g.warm);

/** A private copy (sides, setup notes) has another id but the same name: that is not a swap. */
const isSwapped = (t: RoutineDetail["exercises"][number], b: SessionBlockView) => t.exerciseId !== b.exercise.id && t.exerciseName !== b.exercise.name;

/** After a mid-exercise swap two blocks share one routine exercise: the last one takes its place, `did` has the working sets of the earlier ones (null: done with another lift). */
function slots(blocks: SessionBlockView[]): { b: SessionBlockView; did: (SetGroup | null)[] }[] {
  return blocks.flatMap((b, k) => {
    const mate = (x: SessionBlockView) => b.routineExerciseId != null && x.routineExerciseId === b.routineExerciseId;
    if (blocks.slice(k + 1).some(mate)) return [];
    return [{ b, did: blocks.slice(0, k).filter(mate).flatMap((x) => working(x).map((g) => (x.exercise.id === b.exercise.id ? g : null))) }];
  });
}

export function templateChanges(all: SessionBlockView[], detail: RoutineDetail | null): string[] {
  if (!detail) return [];
  const merged = slots(all);
  const blocks = merged.map((x) => x.b);
  const out: string[] = [];
  const byId = new Map(detail.exercises.map((e) => [e.id, e]));
  for (const b of blocks) if (!b.routineExerciseId || !byId.has(b.routineExerciseId)) out.push(`Added ${b.exercise.name}`);
  const present = new Set(blocks.map((b) => b.routineExerciseId).filter(Boolean));
  for (const e of detail.exercises) if (!present.has(e.id)) out.push(`Removed ${e.exerciseName}`);
  const kept = blocks.map((b) => b.routineExerciseId).filter((id): id is string => id != null && byId.has(id));
  const planned = [...detail.exercises].sort((x, y) => x.orderIndex - y.orderIndex).map((e) => e.id).filter((id) => kept.includes(id));
  if (kept.some((id, i) => id !== planned[i])) out.push("Changed the exercise order");
  for (const { b, did } of merged) {
    const before = did.length;
    const t = b.routineExerciseId ? byId.get(b.routineExerciseId) : undefined;
    if (!t) continue;
    if (isSwapped(t, b)) out.push(`Swapped ${t.exerciseName} for ${b.exercise.name}`);
    const groups = working(b);
    const targets = t.sets.filter((s) => s.setType !== "warmup");
    const n = before + groups.length;
    if (n > targets.length) out.push(`${b.exercise.name}: ${n} sets instead of ${targets.length}`);
    const switched = groups.some((g, i) => targets[before + i] != null && (targets[before + i]!.laterality === "unilateral") !== perSide(g));
    if (switched) out.push(`${b.exercise.name}: ${groups.some(perSide) ? "per side" : "both sides"}`);
  }
  return out;
}

const perSide = (g: { sets: { side?: unknown }[] }) => g.sets.length === 2 || g.sets[0]?.side != null;
const plannedSet = (s: RoutineDetail["exercises"][number]["sets"][number], setNo: number): RoutineSetInput => ({
  setNo, setType: s.setType, targetWeightKg: s.targetWeightKg, targetReps: s.targetReps, targetRepsMax: s.targetRepsMax, targetDurationSec: s.targetDurationSec,
  targetDistanceM: s.targetDistanceM, targetRirMin: s.targetRirMin, targetRirMax: s.targetRirMax, laterality: s.laterality,
});

/** The routine as this workout changed it. Everything the workout does not say (sets not logged, rest, notes, warm-ups, rep ranges) is carried over. */
export function structureInput(blocks: SessionBlockView[], detail: RoutineDetail): NewRoutineInput {
  const byId = new Map(detail.exercises.map((e) => [e.id, e]));
  return {
    name: detail.routine.name, folderId: detail.routine.folderId, description: detail.routine.description,
    exercises: slots(blocks).map(({ b, did }, i) => {
      const t = b.routineExerciseId ? byId.get(b.routineExerciseId) : undefined;
      const warm = (t?.sets ?? []).filter((s) => s.setType === "warmup");
      const targets = (t?.sets ?? []).filter((s) => s.setType !== "warmup");
      const first = Math.min(...(t?.sets ?? []).map((x) => x.setNo), 1) > 0 && t?.sets.length ? 1 : 0; // generated programs count from 1
      const swapped = t != null && isSwapped(t, b);
      const all = [...did, ...working(b)];
      const done = swapped ? all.filter((g) => g != null) : all; // a new lift starts at its own set 1; the same lift keeps its places
      const keep = (x: typeof targets[number], n: number) => ({ ...plannedSet(x, first + n), ...(swapped ? { targetWeightKg: null } : {}) }); // another lift's weight says nothing about this one
      const total = Math.max(targets.length, all.length);
      return {
        exerciseId: b.exercise.id, orderIndex: i, supersetGroup: t?.supersetGroup ?? null, restSec: t?.restSec ?? null, note: t?.note ?? null, repClass: t?.repClass ?? null,
        sets: [...warm.map(keep), ...Array.from({ length: total }, (_, si) => {
          const ts = targets[si], s = done[si]?.sets[0];
          if (!s) return keep(ts ?? targets.at(-1)!, warm.length + si); // not done, or done with the other lift: still planned
          const range = ts?.targetRepsMax != null; // a rep range is a plan, one day's reps don't replace it
          return {
            setNo: first + warm.length + si, setType: s.setType, targetWeightKg: s.weightKg, targetReps: range ? ts.targetReps : s.reps, targetRepsMax: range ? ts.targetRepsMax : null,
            targetDurationSec: s.durationSec, targetDistanceM: s.distanceM, laterality: perSide(done[si]!) ? "unilateral" as const : "bilateral" as const,
            targetRirMin: ts?.targetRirMin ?? null, targetRirMax: ts?.targetRirMax ?? null,
          };
        })],
      };
    }),
  };
}
