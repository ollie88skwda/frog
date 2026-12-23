import { DateTimePicker } from "@expo/ui/community/datetime-picker";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { useCall, type EngineError } from "../../engine";
import { useTheme } from "../../theme";
import { Button, Sheet, Text } from "../../ui";
import { localDateKey } from "./format";
import { retroStart } from "./logic";
import { openSession } from "./nav";
import { AFTER_SHEET_MS } from "./useStartGuard";

/** Pick a day up to today and log a workout on it. */
export function LogPastSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { c, mode } = useTheme();
  const call = useCall();
  const router = useRouter();
  const [day, setDay] = useState(() => new Date());
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (visible) { setDay(new Date()); setError(null); } }, [visible]);
  function start() {
    try {
      const s = call("session.start", { startedAt: retroStart(localDateKey(day.getTime()), Date.now()) });
      onClose();
      setTimeout(() => openSession(router, s.id), AFTER_SHEET_MS);
    } catch (e) { setError((e as EngineError).message ?? "Could not start a workout."); }
  }
  return (
    <Sheet visible={visible} onClose={onClose} title="Log a past workout" scroll
      footer={<Button testID="log-past-start" full label="Log workout" onPress={start} />}>
      <DateTimePicker testID="log-past-day" value={day} mode="date" display="inline" maximumDate={new Date()} accentColor={c.accent} themeVariant={mode === "night" ? "dark" : "light"} onValueChange={(_, d) => setDay(d)} />
      {error ? <Text tone="danger" accessibilityRole="alert">{error}</Text> : null}
    </Sheet>
  );
}
