// When the workout started: the same two rows in Workout details and in Finish workout.
import { NavGroup, Stepper } from "../../ui";
import { isPastDayLog } from "./logic";

export const dayLabel = (ms: number) => new Date(ms).toLocaleDateString([], { month: "short", day: "numeric" });
const time = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

export function Started({ startedAt, createdAt, onShift }: { startedAt: number; createdAt: number; onShift: (min: number) => void }) {
  const past = isPastDayLog({ startedAt, createdAt });
  return (
    <NavGroup title={past ? `Started ${dayLabel(startedAt)}` : "Started"}>
      <Stepper testID="details-start" label="Time" value={time(startedAt)} onMinus={() => onShift(-5)} onPlus={() => onShift(5)} />
      <Stepper testID="details-start-hour" label="Hour" value={new Date(startedAt).toLocaleTimeString([], { hour: "numeric" })} onMinus={() => onShift(-60)} onPlus={() => onShift(60)} />
    </NavGroup>
  );
}
