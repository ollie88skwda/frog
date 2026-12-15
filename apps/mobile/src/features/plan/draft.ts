import type { Exercise, Laterality, NewRoutineInput, RoutineDetail, RoutineSetInput, SetType, WeightUnit } from "../../engine";
import { fieldsOf } from "../library/taxonomy";
import { displayToKg, fmtDuration, kgToDisplay, num, parseDuration } from "./format";

export type DSet = { key: string; setType: SetType; weight: string; reps: string; repsMax: string; dur: string; dist: string; rirMin: string; rirMax: string; laterality: Laterality };
export type DEx = {
  key: string; exerciseId: string; name: string; type: string; isCustom: boolean; machineId: string | null; machineName: string | null;
  defaultLaterality: Laterality; note: string; sets: DSet[];
};
let k = 0;
export const nk = () => `k${++k}`;

export const REP_PRESETS: { label: string; min: number; max: number }[] = [
  { label: "4-8 reps", min: 4, max: 8 }, { label: "6-10 reps", min: 6, max: 10 }, { label: "8-12 reps", min: 8, max: 12 }, { label: "10-15 reps", min: 10, max: 15 }, { label: "12-20 reps", min: 12, max: 20 },
];
export const RIR_PRESETS: { label: string; min: number; max: number }[] = [
  { label: "0 RIR (to failure)", min: 0, max: 0 }, { label: "0-1 RIR", min: 0, max: 1 }, { label: "1-2 RIR", min: 1, max: 2 }, { label: "1-3 RIR", min: 1, max: 3 }, { label: "2-3 RIR", min: 2, max: 3 },
];

export function newSet(from: Partial<DSet> | null, lat: Laterality): DSet {
  return { key: nk(), setType: "normal", weight: from?.weight ?? "", reps: from?.reps ?? "", repsMax: from?.repsMax ?? "", dur: from?.dur ?? "", dist: from?.dist ?? "", rirMin: from?.rirMin ?? "1", rirMax: from?.rirMax ?? "2", laterality: from?.laterality ?? lat };
}

export function exFromExercise(e: Pick<Exercise, "id" | "name" | "exerciseType" | "isCustom" | "machineId" | "laterality" | "defaultRepsMin" | "defaultRepsMax">, machineName: string | null, sets = 3): DEx {
  const lat: Laterality = e.laterality === "unilateral" ? "unilateral" : "bilateral";
  const f = fieldsOf(e.exerciseType);
  const base: Partial<DSet> = { reps: f.reps ? String(e.defaultRepsMin ?? 8) : "", repsMax: f.reps && e.defaultRepsMax && e.defaultRepsMax !== e.defaultRepsMin ? String(e.defaultRepsMax) : "", rirMin: f.reps ? "1" : "", rirMax: f.reps ? "2" : "" };
  return { key: nk(), exerciseId: e.id, name: e.name, type: e.exerciseType, isCustom: e.isCustom, machineId: e.machineId, machineName, defaultLaterality: lat, note: "", sets: Array.from({ length: sets }, () => newSet(base, lat)) };
}

export function draftFromDetail(d: RoutineDetail, u: WeightUnit, info: (id: string) => { type: string; isCustom: boolean; machineId: string | null; machineName: string | null; lat: Laterality }): DEx[] {
  return d.exercises.map((re) => {
    const i = info(re.exerciseId);
    return {
      key: nk(), exerciseId: re.exerciseId, name: re.exerciseName, type: i.type, isCustom: i.isCustom, machineId: i.machineId, machineName: i.machineName, defaultLaterality: i.lat, note: re.note ?? "",
      sets: re.sets.slice().sort((a, b) => a.setNo - b.setNo).map((s) => ({
        key: nk(), setType: s.setType, weight: s.targetWeightKg != null ? String(kgToDisplay(s.targetWeightKg, u)) : "", reps: s.targetReps != null ? String(s.targetReps) : "", repsMax: s.targetRepsMax != null ? String(s.targetRepsMax) : "",
        dur: s.targetDurationSec != null ? fmtDuration(s.targetDurationSec) : "", dist: s.targetDistanceM != null ? String(Math.round(s.targetDistanceM / (u === "lb" ? 1609.344 : 1000) * 100) / 100) : "",
        rirMin: s.targetRirMin != null ? String(s.targetRirMin) : "", rirMax: s.targetRirMax != null ? String(s.targetRirMax) : "", laterality: s.laterality ?? i.lat,
      })),
    };
  });
}

/** Draft -> engine input (inventory "Save routine input mapping"): fields nulled when the type lacks them; inverted RIR range dropped. */
export function toInput(name: string, folderId: string | null, note: string, exs: DEx[], u: WeightUnit): NewRoutineInput {
  return {
    name: name.trim() || "Untitled routine", folderId, description: note.trim() || null,
    exercises: exs.map((e, i) => {
      const f = fieldsOf(e.type);
      return {
        exerciseId: e.exerciseId, orderIndex: i, note: e.note.trim() || null,
        sets: e.sets.map((s, n): RoutineSetInput => {
          const w = num(s.weight), r = num(s.reps), rm = num(s.repsMax), lo = num(s.rirMin), hi = num(s.rirMax), dist = num(s.dist);
          const inverted = lo != null && hi != null && lo > hi;
          return {
            setNo: n + 1, setType: s.setType,
            targetWeightKg: f.weight && w != null ? Math.round(displayToKg(w, u) * 1000) / 1000 : null,
            targetReps: f.reps ? r : null, targetRepsMax: f.reps && r != null && rm != null && rm > r ? rm : null,
            targetDurationSec: f.duration ? parseDuration(s.dur) : null,
            targetDistanceM: f.distance && dist != null ? Math.round(dist * (u === "lb" ? 1609.344 : 1000)) : null,
            targetRirMin: f.reps && !inverted ? lo : null, targetRirMax: f.reps && !inverted ? hi : null, laterality: s.laterality,
          };
        }),
      };
    }),
  };
}
