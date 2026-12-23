// The one way to start a workout: never a second one beside an open one, never ends or deletes the open one.
import { useRouter } from "expo-router";
import { Alert } from "react-native";
import type { Id } from "../../engine/types";
import { openSession } from "../history/nav";
import { openWorkoutId } from "./logic";

/**
 * `const startWorkout = useStartWorkout(); startWorkout(() => call("session.start", {}))`.
 * The engine refuses a second open workout (SESSION_OPEN): the person can continue the open one or cancel.
 * Any other error from `start` is thrown to the caller.
 */
export function useStartWorkout() {
  const router = useRouter();
  return (start: () => { id: Id }) => {
    let id: Id;
    try {
      id = start().id;
    } catch (e) {
      const open = openWorkoutId(e);
      if (!open) throw e;
      Alert.alert("You have a workout open", undefined, [
        { text: "Cancel", style: "cancel" },
        { text: "Continue it", onPress: () => openSession(router, open) },
      ]);
      return;
    }
    openSession(router, id);
  };
}
