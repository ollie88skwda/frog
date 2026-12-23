import type { Exercise, Laterality, NewRoutineInput, RoutineDetail, RoutineSet, RoutineSetInput, SetType, WeightUnit } from "../../engine";
import { fieldsOf } from "../library/taxonomy";
import { displayToKg, fmtDuration, kgToDisplay, num, parseDuration } from "./format";

type SetText = { weight: string; reps: string; repsMax: string; dur: string; dist: string; rirMin: string; rirMax: string };
/** `from` = the stored set and the text it was shown as. A field whose text is untouched saves the stored value, never the rounded text. */
export type DSet = { key: string; from?: { row: RoutineSet; text: SetText; lat: Laterality }; setType: SetType; weight: string; reps: string; repsMax: string; dur: string; dist: string; rirMin: string; rirMax: string; laterality: Laterality };
export type DEx = {
  key: string; exerciseId: string; name: string; type: string; isCustom: boolean; machineId: string | null; machineName: string | null;
  defaultLaterality: Laterality; note: string; sets: DSet[];
  /** Stored fields the editor has no control for: saving replaces the rows, so they travel with the draft. */
  restSec: number | null; supersetGroup: number | null; repClass: string | null;
};
let k = 0;
export const nk = () => `k${++k}`;

export const REP_PRESETS: { label: string; min: number; max: number }[] = [
  { label: "4-8 reps", min: 4, max: 8 }, { label: "6-10 reps", min: 6, max: 10 }, { label: "8-12 reps", min: 8, max: 12 }, { label: "10-15 reps", min: 10, max: 15 }, { label: "12-20 reps", min: 12, max: 20 },
];
export const RIR_PRESETS: { label: string; min: number; max: number }[] = [
  { label: "0 to spare (failure)", min: 0, max: 0 }, { label: "0-1 to spare", min: 0, max: 1 }, { label: "1-2 to spare", min: 1, max: 2 }, { label: "1-3 to spare", min: 1, max: 3 }, { label: "2-3 to spare", min: 2, max: 3 },
];

export function newSet(from: Partial<DSet> | null, lat: Laterality): DSet {
  return { key: nk(), setType: "normal", weight: from?.weight ?? "", reps: from?.reps ?? "", repsMax: from?.repsMax ?? "", dur: from?.dur ?? "", dist: from?.dist ?? "", rirMin: from?.rirMin ?? "1", rirMax: from?.rirMax ?? "2", laterality: from?.laterality ?? lat };
}

export function exFromExercise(e: Pick<Exercise, "id" | "name" | "exerciseType" | "isCustom" | "machineId" | "laterality" | "defaultRepsMin" | "defaultRepsMax">, machineName: string | null, sets = 3): DEx {
  const lat: Laterality = e.laterality === "unilateral" ? "unilateral" : "bilateral";
  const f = fieldsOf(e.exerciseType);
  const base: Partial<DSet> = { reps: f.reps ? String(e.defaultRepsMin ?? 8) : "", repsMax: f.reps && e.defaultRepsMax && e.defaultRepsMax !== e.defaultRepsMin ? String(e.defaultRepsMax) : "", rirMin: f.reps ? "1" : "", rirMax: f.reps ? "2" : "" };
  return { key: nk(), exerciseId: e.id, name: e.name, type: e.exerciseType, isCustom: e.isCustom, machineId: e.machineId, machineName, defaultLaterality: lat, note: "", restSec: null, supersetGroup: null, repClass: null, sets: Array.from({ length: sets }, () => newSet(base, lat)) };
}

export function draftFromDetail(d: RoutineDetail, u: WeightUnit, info: (id: string) => { type: string; isCustom: boolean; machineId: string | null; machineName: string | null; lat: Laterality }): DEx[] {
  return d.exercises.map((re) => {
    const i = info(re.exerciseId);
    return {
      key: nk(), exerciseId: re.exerciseId, name: re.exerciseName, type: i.type, isCustom: i.isCustom, machineId: i.machineId, machineName: i.machineName, defaultLaterality: i.lat, note: re.note ?? "",
      restSec: re.restSec, supersetGroup: re.supersetGroup, repClass: re.repClass ?? null,
      sets: re.sets.slice().sort((a, b) => a.setNo - b.setNo).map((s) => {
        const text: SetText = {
        weight: s.targetWeightKg != null ? String(kgToDisplay(s.targetWeightKg, u)) : "", reps: s.targetReps != null ? String(s.targetReps) : "", repsMax: s.targetRepsMax != null ? String(s.targetRepsMax) : "",
        dur: s.targetDurationSec != null ? fmtDuration(s.targetDurationSec) : "", dist: s.targetDistanceM != null ? String(Math.round(s.targetDistanceM / (u === "lb" ? 1609.344 : 1000) * 100) / 100) : "",
        rirMin: s.targetRirMin != null ? String(s.targetRirMin) : "", rirMax: s.targetRirMax != null ? String(s.targetRirMax) : "",
        };
        return { key: nk(), setType: s.setType, laterality: s.laterality ?? i.lat, ...text, from: { row: s, text, lat: s.laterality ?? i.lat } };
      }),
    };
  });
}

/** What an unnamed routine is saved as, from its lifts: "Bench Press, Barbell Row and 2 more". */
export function suggestName(exs: { name: string }[]): string {
  const n = [...new Set(exs.map((e) => e.name))];
  if (n.length < 3) return n.join(" and ") || "New routine";
  return `${n[0]}, ${n[1]} and ${n.length - 2} more`;
}

/** Draft -> engine input (inventory "Save routine input mapping"): fields nulled when the type lacks them; inverted RIR range dropped. */
export function toInput(name: string, folderId: string | null, note: string, exs: DEx[], u: WeightUnit): NewRoutineInput {
  return {
    name: name.trim() || suggestName(exs), folderId, description: note.trim() || null,
    exercises: exs.map((e, i) => {
      const f = fieldsOf(e.type);
      // keep the stored numbering (web counts from 0, generated programs from 1)
      const stored = e.sets.flatMap((s) => (s.from ? [s.from.row.setNo] : []));
      const firstNo = stored.length && Math.min(...stored) > 0 ? 1 : 0;
      return {
        exerciseId: e.exerciseId, orderIndex: i, note: e.note.trim() || null, restSec: e.restSec, supersetGroup: e.supersetGroup, repClass: e.repClass,
        sets: e.sets.map((s, n): RoutineSetInput => {
          const w = num(s.weight), r = num(s.reps), rm = num(s.repsMax), lo = num(s.rirMin), hi = num(s.rirMax), dist = num(s.dist);
          const inverted = lo != null && hi != null && lo > hi;
          const f0 = s.from, same = (...k: (keyof SetText)[]) => !!f0 && k.every((x) => s[x] === f0.text[x]);
          const reps = same("reps", "repsMax"), rir = same("rirMin", "rirMax");
          return {
            setNo: firstNo + n, setType: s.setType,
            targetWeightKg: same("weight") ? f0!.row.targetWeightKg : f.weight && w != null ? Math.round(displayToKg(w, u) * 1000) / 1000 : null,
            targetReps: reps ? f0!.row.targetReps : f.reps ? r : null, targetRepsMax: reps ? f0!.row.targetRepsMax : f.reps && r != null && rm != null && rm > r ? rm : null,
            targetDurationSec: same("dur") ? f0!.row.targetDurationSec : f.duration ? parseDuration(s.dur) : null,
            targetDistanceM: same("dist") ? f0!.row.targetDistanceM : f.distance && dist != null ? Math.round(dist * (u === "lb" ? 1609.344 : 1000)) : null,
            targetRirMin: rir ? f0!.row.targetRirMin : f.reps && !inverted ? lo : null, targetRirMax: rir ? f0!.row.targetRirMax : f.reps && !inverted ? hi : null, laterality: f0 && f0.lat === s.laterality ? f0.row.laterality : s.laterality,
          };
        }),
      };
    }),
  };
}
