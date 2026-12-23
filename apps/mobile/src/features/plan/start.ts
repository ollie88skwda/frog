// Start buttons on Today, Plan, a routine and My program: the shared guard, plus the check-in and a plain error.
import { type Id, useCall } from "../../engine";
import { useStartWorkout } from "../session/start";
import { checkin, setCheckin } from "../today/checkin";
import { useAttempt } from "./parts";

/** Pass a routine, or nothing for an empty workout. */
export function useStartFromPlan() {
  const call = useCall();
  const attempt = useAttempt();
  const startWorkout = useStartWorkout();
  return (routineId?: Id) => {
    attempt(
      () =>
        startWorkout(() => {
          const values = checkin();
          const conditionValues = Object.keys(values).length
            ? values
            : undefined;
          const s = routineId
            ? call("session.startFromRoutine", { routineId, conditionValues })
            : call("session.start", { conditionValues });
          setCheckin({});
          return s;
        }),
      "Couldn't start.",
    );
  };
}
