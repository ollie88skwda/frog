// When the workout started: the same two rows in Workout details and in Finish workout.
import { NavGroup, Stepper } from "../../ui";

export const dayLabel = (ms: number) =>
  new Date(ms).toLocaleDateString([], { month: "short", day: "numeric" });
const minutes = (ms: number) =>
  String(new Date(ms).getMinutes()).padStart(2, "0");

export function Started({
  startedAt,
  past,
  onShift,
}: {
  startedAt: number;
  past: boolean;
  onShift: (min: number) => void;
}) {
  return (
    <NavGroup title={past ? `Started ${dayLabel(startedAt)}` : "Started"}>
      <Stepper
        testID="details-start-hour"
        label="Hour"
        value={new Date(startedAt).toLocaleTimeString([], { hour: "numeric" })}
        onMinus={() => onShift(-60)}
        onPlus={() => onShift(60)}
      />
      <Stepper
        testID="details-start"
        label="Minutes"
        value={minutes(startedAt)}
        onMinus={() => onShift(-5)}
        onPlus={() => onShift(5)}
      />
    </NavGroup>
  );
}
