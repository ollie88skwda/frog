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
    "e1RM = Brzycki with RIR, sets of 10 or fewer total reps.",
    "A change under 10% reads as normal swing.",
    "Every verdict is a best guess with a confidence percentage that rises as you log more sessions of the lift. Tap a lift for what would raise it.",
  ],
  volume: [
    "Fractional hard sets: direct 1, indirect 0.5. The 10-20 band is a starting range, not a target.",
    "Tap a muscle for its own confidence number and the lifts behind it.",
  ],
  effort: [
    "RIR is an estimate, about ±1 rep.",
    'Each lift shows the last set\'s RIR per session, oldest to newest. "–" = not logged.',
  ],
  lab: [
    "Correlation, not causation: each finding compares your top sets on high and low days of a condition.",
    "n = sessions on high days / low days.",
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
