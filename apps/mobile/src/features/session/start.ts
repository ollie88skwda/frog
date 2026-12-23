// The one way to start a workout: never a second one beside an open one, never ends or deletes the open one.
import { useRouter } from "expo-router";
import { Alert } from "react-native";
import { useCall } from "../../engine";
import type { Id } from "../../engine/types";
import { openSession } from "../history/nav";

/**
 * `const startWorkout = useStartWorkout(); startWorkout(() => call("session.start", {}))`.
 * With a workout already open, `start` is not run: the person can continue it or cancel.
 * Errors from `start` are thrown to the caller.
 */
export function useStartWorkout() {
  const call = useCall();
  const router = useRouter();
  return (start: () => { id: Id }) => {
    const open = call("session.active", {});
    if (!open) return openSession(router, start().id);
    Alert.alert("You have a workout open", undefined, [
      { text: "Cancel", style: "cancel" },
      { text: "Continue it", onPress: () => openSession(router, open.id) },
    ]);
  };
}
