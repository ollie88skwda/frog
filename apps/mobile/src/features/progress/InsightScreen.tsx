import { useState } from "react";
import type { ProgressRange } from "../../engine";
import { Page } from "../../ui";
import { InfoNote } from "../lessons/InfoTip";
import { INSIGHTS, type Insight } from "./insights";
import { Coach, Effort, Findings, Strength, Volume } from "./sections";

/** What the (i) says on each page. */
const INFO: Partial<Record<Insight, string[]>> = {
  strength: [
    "Estimated max is the most you could probably lift once, worked out from sets of 10 reps or fewer (Brzycki formula, counting RIR).",
    "A change under 10% reads as normal swing.",
    "Every verdict is a best guess. Its confidence rises as you log more workouts with the exercise.",
  ],
  volume: [
    "A hard set is one close to your limit, or one with no RIR logged. Warm-ups never count.",
    "It counts 1 for the main muscle and half for a helping muscle. 10-20 sets a week is a starting range, not a rule.",
  ],
  effort: ["RIR is how many more reps you could have done when you stopped."],
  lab: [
    "Correlation, not causation: each finding compares your top sets on high and low days of a condition.",
    "The two numbers are workouts on high days and on low days.",
  ],
};

/** One part of Progress on its own page. "body" is Measures now: the route redirects before it gets here. */
export function InsightScreen({ s }: { s: Exclude<Insight, "body"> }) {
  const [range, setRange] = useState<ProgressRange>("12w");
  return (
    <Page
      fallback="/progress"
      title={INSIGHTS[s]}
      testID={`screen-insight-${s}`}
      backID="insight-back"
      right={
        INFO[s] ? (
          <InfoNote
            testID="progress-section-info"
            title={INSIGHTS[s]}
            lines={INFO[s]}
          />
        ) : undefined
      }
    >
      {s === "strength" ? <Strength range={range} onRange={setRange} /> : null}
      {s === "volume" ? <Volume range={range} onRange={setRange} /> : null}
      {s === "effort" ? <Effort range={range} onRange={setRange} /> : null}
      {s === "coach" ? <Coach /> : null}
      {s === "lab" ? <Findings /> : null}
    </Page>
  );
}
