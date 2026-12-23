import { useState } from "react";
import { ScrollView } from "react-native";
import { type ProgressRange, useEngine } from "../../engine";
import { Pill } from "../../ui";
import { InfoNote } from "../lessons/InfoTip";
import { INSIGHTS, type Insight } from "./insights";
import { ReportScreen } from "./ReportScreen";
import { Body, Coach, Effort, Lab, RANGES, Strength, Volume } from "./sections";

/** The web's "About <section>" text (screens/progress.tsx). */
const INFO: Partial<Record<Insight, string[]>> = {
  strength: [
    "Estimated max is the most you could probably lift once, worked out from sets of 10 reps or fewer (Brzycki formula, counting reps left).",
    "A change under 10% reads as normal swing.",
    "Every verdict is a best guess with a confidence percentage that rises as you log more workouts with the lift. Tap a lift for what would raise it.",
  ],
  volume: [
    "A hard set counts 1 for the main muscle and half for a helping muscle. The 10-20 band is a starting range, not a target.",
    "Tap a muscle for its own confidence number and the lifts behind it.",
  ],
  effort: [
    "Reps left is how many more you could have done. It is your own guess, give or take 1.",
    'Each lift shows reps left on the last set of each workout, oldest first. "–" means not logged.',
  ],
  lab: [
    "Correlation, not causation: each finding compares your top sets on high and low days of a condition.",
    "The two numbers are workouts on high days and on low days.",
  ],
};
const RANGED: Insight[] = ["strength", "volume", "effort"];

/** One part of Progress on its own page. */
export function InsightScreen({ s }: { s: Insight }) {
  const [range, setRange] = useState<ProgressRange>("12w");
  const units = useEngine("today.get", {}).data?.units;
  return (
    <ReportScreen
      title={INSIGHTS[s]}
      testID={`screen-insight-${s}`}
      backID="insight-back"
      right={
        INFO[s] ? (
          <InfoNote
            testID="progress-section-info"
            title={`About ${INSIGHTS[s].toLowerCase()}`}
            lines={INFO[s]}
          />
        ) : undefined
      }
    >
      {RANGED.includes(s) ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }}
          style={{ marginHorizontal: -20, flexGrow: 0 }}
        >
          {RANGES.map((r) => (
            <Pill
              key={r.value}
              testID={`progress-range-${r.value}`}
              label={r.label}
              on={range === r.value}
              onPress={() => setRange(r.value)}
            />
          ))}
        </ScrollView>
      ) : null}
      {s === "strength" ? <Strength range={range} /> : null}
      {s === "volume" ? <Volume range={range} /> : null}
      {s === "effort" ? <Effort range={range} /> : null}
      {s === "body" && units ? <Body units={units} /> : null}
      {s === "coach" ? <Coach /> : null}
      {s === "lab" ? <Lab /> : null}
    </ReportScreen>
  );
}
