import type { EngineError, useCall } from "../../engine";
import { confirmDestructive } from "../../ui";

type Call = ReturnType<typeof useCall>;

/**
 * Changing your own exercise to one side at a time rewrites its logged sets: each becomes left, with a right copy, and
 * switching back does not undo it. So that change asks first; everything else runs `go` at once.
 * `onSave`: the change waits for a Save button.
 */
export function askBeforeSplit(
  call: Call,
  id: string,
  laterality: string,
  go: () => void,
  onSave = false,
) {
  if (laterality === "unilateral") {
    let rewrites = true; // can't tell: ask
    try {
      const d = call("exercise.detail", { id });
      if (d) {
        const e = d.exercise;
        // A built-in gets a copy instead, and that leaves its sets alone.
        const own = e.id === id && e.isCustom && e.ownerId !== null;
        rewrites = own && e.laterality !== "unilateral" && d.hasLoggedSets;
      }
    } catch {
      // keep asking
    }
    if (rewrites) {
      confirmDestructive({
        title: "Split past sets into left and right?",
        message: `${onSave ? "When you save, sets" : "Sets"} you've logged for this exercise will each be recorded as a left set and a right set. Switching back to both together doesn't undo it.`,
        action: "Split past sets",
        onConfirm: go,
      });
      return;
    }
  }
  go();
}

/** Sides in a workout's More settings. Built-ins are read-only: the change goes on your own copy, like setup notes and machines. */
export function changeWorkoutSides(
  call: Call,
  block: { id: string; exercise: { id: string } },
  laterality: "unilateral" | "bilateral",
  onError: (e: unknown) => void,
) {
  const id = block.exercise.id;
  const patch = { laterality };
  askBeforeSplit(call, id, laterality, () => {
    try {
      try {
        call("exercise.update", { id, patch });
      } catch (e) {
        if ((e as EngineError).code !== "READONLY_ROW") throw e;
        call("exercise.fork", { id, patch, sessionExerciseId: block.id });
      }
    } catch (e) {
      onError(e);
    }
  });
}
