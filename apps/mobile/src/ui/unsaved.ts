import { usePreventRemove } from "expo-router";
import { useState } from "react";
import { confirmDestructive } from "./confirm";

/**
 * Unsaved-changes guard for any editor. While `dirty`, Back and the edge swipe ask first.
 * - After a successful save call `allow()`, then leave: `guard.allow(); router.back();`
 * - An editor inside a Sheet, or a Back that only changes a step, wraps its own exit: `onClose={() => guard.ask(close)}`
 */
export function useUnsavedGuard(dirty: boolean) {
  const [allowed, setAllowed] = useState(false);
  if (!dirty && allowed) setAllowed(false); // saved and still here: guard the next edit too
  const discard = (go: () => void) =>
    confirmDestructive({
      title: "Discard changes?",
      message: "What you changed here is not saved.",
      action: "Discard changes",
      onConfirm: go,
    });
  const disable = usePreventRemove(dirty && !allowed, ({ repeat }) =>
    discard(() => {
      setAllowed(true);
      repeat();
    }),
  );
  return {
    allow: () => {
      setAllowed(true);
      disable();
    },
    ask: (leave: () => void) => (dirty ? discard(leave) : leave()),
  };
}
