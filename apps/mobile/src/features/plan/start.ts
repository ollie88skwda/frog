// The one way a workout is started from Today, Plan and My program.
import { useRouter } from "expo-router";
import { Alert } from "react-native";
import { useCall, type Id } from "../../engine";
import { openSession } from "../history/nav";
import { checkin, setCheckin } from "../today/checkin";
import { useAttempt } from "./parts";

/** Pass a routine, or nothing for an empty workout. Never starts a second one and never ends the open one. */
export function useStartWorkout() {
  const call = useCall();
  const router = useRouter();
  const attempt = useAttempt();
  return (routineId?: Id) => {
    const open = attempt(() => call("session.active", {}), "Couldn't start.");
    if (open === undefined) return;
    if (open) {
      Alert.alert("You have a workout open", undefined, [
        { text: "Continue it", onPress: () => openSession(router, open.id) },
        { text: "Cancel", style: "cancel" },
      ]);
      return;
    }
    const values = checkin();
    const conditionValues = Object.keys(values).length ? values : undefined;
    const s = attempt(
      () => (routineId ? call("session.startFromRoutine", { routineId, conditionValues }) : call("session.start", { conditionValues })),
      "Couldn't start.",
    );
    if (!s) return;
    setCheckin({});
    openSession(router, s.id);
  };
}
