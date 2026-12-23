import { useRouter } from "expo-router";
import { Alert } from "react-native";
import { useCall } from "../../engine";
import { startUnlessOpen } from "./logic";
import { openSession } from "./nav";

/**
 * Wrap anything that starts a workout: with one already open it asks to continue that one instead.
 * The open workout is never ended or deleted here. `beforeOpen` closes a sheet first.
 */
export function useStartGuard() {
  const call = useCall();
  const router = useRouter();
  return (start: () => void, beforeOpen?: () => void) => {
    startUnlessOpen(call("session.active", {})?.id ?? null, start, (id) =>
      Alert.alert("You have a workout open", undefined, [
        { text: "Cancel", style: "cancel" },
        {
          text: "Continue it",
          onPress: () => {
            if (!beforeOpen) return openSession(router, id);
            beforeOpen();
            setTimeout(() => openSession(router, id), AFTER_SHEET_MS);
          },
        },
      ]),
    );
  };
}

/** iOS cannot present the workout while a sheet is still closing. */
export const AFTER_SHEET_MS = 450;
