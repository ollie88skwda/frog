import { useEngine } from "../../engine";
import type { Id } from "../../engine/types";

/** Setup notes live on the exercise (exercise.notes), shown under the title every session. */
export function useSetupNote(exerciseId: Id): string {
  return (useEngine("exercise.get", { id: exerciseId }).data?.notes ?? "").trim();
}
