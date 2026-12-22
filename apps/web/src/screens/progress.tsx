// Progress tab: tabs directly under the title, Overview first. The section is
// the `?s=` search param; "lab" is Findings' key so old links keep working, and
// the retired "coach" falls through to Overview.
import { useEffect, useMemo, useRef } from "react";
import { useSearchParams } from "react-router";
import { InfoNote } from "@/components/data";
import {
  PROGRESS_SCOPES,
  type ProgressScope,
} from "@/components/progress/derive";
import { Pick } from "@/components/progress/pick";
import {
  BodySection,
  EffortSection,
  LabSection,
  OverviewTiles,
  Reports,
  StrengthSection,
  VolumeSection,
} from "@/components/progress/sections";
import { useProgressData } from "@/components/progress/use-progress";
import { ChipGroup, ChipItem } from "@/components/ui/chip";
import { PageHeader } from "@/components/ui/page-header";
import { QueryState } from "@/components/ui/query-state";
import { FadeSwap } from "@/lib/motion";

const SECTIONS = [
  ["overview", "Overview"],
  ["strength", "Strength"],
  ["volume", "Volume"],
  ["effort", "Effort"],
  ["body", "Body"],
  ["lab", "Findings"],
] as const;
const SCOPE_LABELS = Object.fromEntries(
  PROGRESS_SCOPES.map((s) => [s.value, s.label]),
) as Record<ProgressScope, string>;
type SectionKey = (typeof SECTIONS)[number][0];

// Explanations live behind the info icon so each section opens on its data.
const SECTION_INFO: Partial<Record<SectionKey, string[]>> = {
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

export default function ProgressScreen() {
  const [params, setParams] = useSearchParams();
  const d = useProgressData();
  const section: SectionKey =
    SECTIONS.find(([k]) => k === params.get("s"))?.[0] ?? "overview";
  const scope = (PROGRESS_SCOPES.find((s) => s.value === params.get("scope"))
    ?.value ?? "all") as ProgressScope;
  const now = useMemo(() => Date.now(), []);
  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    next.set(k, v);
    setParams(next, { replace: true });
  };

  // Six tabs run past a phone's edge: keep the chosen one in view.
  const tabs = useRef<HTMLDivElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-run per tab
  useEffect(() => {
    tabs.current
      ?.querySelector('[data-state="on"]')
      ?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [section]);

  const info = SECTION_INFO[section] && (
    <InfoNote title={`About ${section === "lab" ? "findings" : section}`}>
      {SECTION_INFO[section]?.map((line) => (
        <p key={line}>{line}</p>
      ))}
    </InfoNote>
  );

  return (
    <div className="mx-auto max-w-2xl pb-6" data-testid="progress-screen">
      <div className="sticky top-0 z-10 bg-bg pt-4 pb-3">
        <PageHeader title="Progress" className="px-4" />
        <ChipGroup
          ref={tabs}
          value={section}
          onValueChange={(v) => v && set("s", v)}
          aria-label="Progress section"
          className="mt-2 flex-nowrap overflow-x-auto px-4"
        >
          {SECTIONS.map(([k, label]) => (
            <ChipItem key={k} value={k} data-testid={`progress-seg-${k}`}>
              {label}
            </ChipItem>
          ))}
        </ChipGroup>
      </div>
      <QueryState
        isLoading={d.isLoading}
        isError={d.isError}
        error={d.error}
        onRetry={d.refetch}
      >
        <h2 className="sr-only">
          {SECTIONS.find(([k]) => k === section)?.[1]}
        </h2>
        {(section === "strength" || section === "effort") && (
          <div className="flex items-center justify-between gap-2 px-4 pb-2">
            <Pick
              options={PROGRESS_SCOPES.map((s) => s.value)}
              value={scope}
              onChange={(v) => set("scope", v)}
              labels={SCOPE_LABELS}
              label="Time range"
              testId="progress-scope"
            />
            {info}
          </div>
        )}
        {section === "lab" && (
          <div className="flex items-center justify-between gap-2 px-4 pb-2">
            <p className="text-xs text-soft">Correlation, not causation</p>
            {info}
          </div>
        )}
        <FadeSwap swapKey={section}>
          {section === "overview" && (
            <>
              <OverviewTiles d={d} now={now} go={(s) => set("s", s)} />
              <Reports />
            </>
          )}
          {section === "volume" && (
            <VolumeSection d={d} now={now} info={info} />
          )}
          {section === "strength" && (
            <StrengthSection d={d} scope={scope} now={now} />
          )}
          {section === "effort" && (
            <EffortSection d={d} scope={scope} now={now} />
          )}
          {section === "body" && <BodySection d={d} now={now} />}
          {section === "lab" && <LabSection />}
        </FadeSwap>
      </QueryState>
    </div>
  );
}
