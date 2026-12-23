import { DateTimePicker } from "@expo/ui/community/datetime-picker";
import { useEffect, useState } from "react";
import { type EngineError, useCall } from "../../engine";
import { useTheme } from "../../theme";
import { Button, Sheet, useToast } from "../../ui";
import { useStartWorkout } from "../session/start";
import { localDateKey } from "./format";
import { retroStart } from "./logic";
import { AFTER_SHEET_MS } from "./nav";

/** Pick a day up to today and log a workout on it. */
export function LogPastSheet({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const { c, mode } = useTheme();
  const call = useCall();
  const startWorkout = useStartWorkout();
  const toast = useToast();
  const [day, setDay] = useState(() => new Date());
  useEffect(() => {
    if (visible) setDay(new Date());
  }, [visible]);
  function start() {
    onClose();
    // after this sheet has closed: iOS cannot present the workout while a sheet is still closing
    setTimeout(() => {
      try {
        startWorkout(() =>
          call("session.start", {
            startedAt: retroStart(localDateKey(day.getTime()), Date.now()),
          }),
        );
      } catch (e) {
        toast((e as EngineError).message ?? "Could not start a workout.");
      }
    }, AFTER_SHEET_MS);
  }
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Log a past workout"
      scroll
      footer={
        <Button
          testID="log-past-start"
          full
          label="Log workout"
          onPress={start}
        />
      }
    >
      <DateTimePicker
        testID="log-past-day"
        value={day}
        mode="date"
        display="inline"
        maximumDate={new Date()}
        accentColor={c.accentText}
        themeVariant={mode === "night" ? "dark" : "light"}
        onValueChange={(_, d) => setDay(d)}
      />
    </Sheet>
  );
}
