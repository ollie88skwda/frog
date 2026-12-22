// Lift page numbers (F7): last time, estimated max, status, best ever,
// plus the BandChart with the personal baseline and "within normal swing" band.

import {
  type RecordsSessionInput,
  toDisplayWeight,
  unitLabel,
} from "@frog/core";
import { CaretDown } from "@phosphor-icons/react";
import { useMemo, useState } from "react";
import {
  Area,
  ComposedChart,
  Line,
  ReferenceArea,
  XAxis,
  YAxis,
} from "recharts";
import {
  ConfidenceBadge,
  DeltaChip,
  EvidenceSheet,
  StatTile,
  TierBadge,
} from "@/components/data";
import { Button } from "@/components/ui/button";
import { type ChartConfig, ChartContainer } from "@/components/ui/chart";
import { HintTip } from "@/components/ui/hint-tip";
import { formatDate } from "@/lib/format";
import { Collapse } from "@/lib/motion";
import { useUnit } from "@/lib/settings";
import { trendYDomain } from "@/lib/trend-domain";
import { cn } from "@/lib/utils";
import {
  displayE1rm,
  liftSeries,
  liftVerdict,
  NOT_ESTIMABLE_NOTE,
  noiseBand,
  selfPercentile,
  verdictWord,
} from "./derive";

const CFG = {
  y: { label: "e1RM", color: "var(--chart-mark)" },
} satisfies ChartConfig;

/** Heaviest working set of the latest session with this lift. */
function lastTopSet(history: RecordsSessionInput[], exerciseId: string) {
  for (let i = history.length - 1; i >= 0; i--) {
    const s = history[i];
    let top: { weightKg: number; reps: number; at: number } | null = null;
    for (const ex of s.exercises) {
      if (ex.exerciseId !== exerciseId) continue;
      for (const x of ex.sets) {
        if (x.setType === "warmup" || x.weightKg == null || x.reps == null)
          continue;
        if (
          !top ||
          x.weightKg > top.weightKg ||
          (x.weightKg === top.weightKg && x.reps > top.reps)
        )
          top = { weightKg: x.weightKg, reps: x.reps, at: s.startedAt };
      }
    }
    if (top) return top;
  }
  return null;
}

export function LiftHeader({
  exerciseId,
  history,
}: {
  exerciseId: string;
  history: RecordsSessionInput[];
}) {
  const { unit } = useUnit();
  const [why, setWhy] = useState(false);
  const now = useMemo(() => Date.now(), []);
  const series = useMemo(
    () => liftSeries(history, exerciseId),
    [history, exerciseId],
  );
  const verdict = liftVerdict(series);
  const st = verdict.kind === "status" ? verdict.status : null;
  const band = noiseBand(st?.baselineMedian ?? null);
  const pct = selfPercentile(series.points, now);
  const last = series.points[series.points.length - 1];
  const best = series.points.reduce((m, p) => Math.max(m, p.e1rm), 0);
  const data = series.points.map((p) => ({ x: p.at, y: displayE1rm(p.e1rm) }));
  const w = (kg: number) => toDisplayWeight(kg, unit);
  const [details, setDetails] = useState(false);
  const lastTop = useMemo(
    () => lastTopSet(history, exerciseId),
    [history, exerciseId],
  );
  const hasDetails = series.flaggedSets.length > 0 || series.noRirSets > 0;

  return (
    <div data-testid="lift-header">
      <div
        className={cn("grid gap-2", series.points.length > 0 && "grid-cols-2")}
      >
        <StatTile
          emphasis
          label="Last time"
          value={
            <span className="text-lg">
              {lastTop
                ? `${w(lastTop.weightKg)} ${unitLabel(unit)} × ${lastTop.reps}`
                : "–"}
            </span>
          }
          basis={lastTop ? formatDate(lastTop.at) : "not logged yet"}
        />
        {series.points.length > 0 && (
          <>
            <StatTile
              label="Estimated max"
              value={last ? w(displayE1rm(last.e1rm)) : "–"}
              unit={last ? unitLabel(unit) : undefined}
              delta={
                st?.deltaPct != null ? (
                  <DeltaChip
                    delta={st.deltaPct}
                    noise={10}
                    unit="%"
                    basis="vs your last 6 sessions' median"
                  />
                ) : undefined
              }
              basis="from your latest top set"
              emphasis
              info={
                <>
                  <p>
                    {last
                      ? "Estimated from your latest session's top set."
                      : NOT_ESTIMABLE_NOTE}
                  </p>
                  <p className="num text-soft">
                    n={series.points.length} sessions
                  </p>
                </>
              }
              onClick={() => setWhy(true)}
            />
            <StatTile
              emphasis
              label="Status"
              value={
                <span className="whitespace-normal text-lg">
                  {verdictWord(verdict)}
                </span>
              }
              basis={
                verdict.kind === "status" && verdict.rough
                  ? verdict.score && verdict.score.level === "low"
                    ? "tentative"
                    : verdict.score
                      ? "best guess"
                      : "log one more session"
                  : verdict.kind === "status"
                    ? "7+ sessions · beta"
                    : verdict.kind === "not_estimable"
                      ? "needs 10 or fewer total reps"
                      : verdict.note
              }
              info={
                <>
                  <p>
                    {verdict.kind === "status" && verdict.rough
                      ? verdict.score
                        ? "A best guess until 7 comparable sessions. Tap the % for what raises it."
                        : "Log one more session to compare."
                      : verdict.kind === "status"
                        ? "7+ comparable sessions · beta"
                        : verdict.kind === "not_estimable"
                          ? NOT_ESTIMABLE_NOTE
                          : verdict.note}
                  </p>
                  <p className="num text-soft">
                    n={series.sessionsLogged} sessions
                  </p>
                </>
              }
              confidence={
                <>
                  {verdict.kind === "status" && verdict.score && (
                    <ConfidenceBadge
                      score={verdict.score}
                      showWord={verdict.score.level === "low"}
                      onClick={() => setWhy(true)}
                    />
                  )}
                  <TierBadge tier={5} onClick={() => setWhy(true)} />
                </>
              }
            />
            <StatTile
              emphasis
              label="Best ever"
              value={w(displayE1rm(best))}
              unit={unitLabel(unit)}
              basis="highest estimated max"
            />
          </>
        )}
      </div>

      {data.length >= 2 ? (
        <div className="mt-3 rounded-md bg-surface p-3">
          <ChartContainer
            config={CFG}
            className="h-44 w-full"
            role="img"
            aria-label={`e1RM trend over ${data.length} sessions${band ? `, normal swing ${w(displayE1rm(band.lo))} to ${w(displayE1rm(band.hi))}` : ""}`}
            data-testid="lift-bandchart"
          >
            <ComposedChart
              data={data}
              margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
            >
              <XAxis
                dataKey="x"
                type="number"
                domain={["dataMin", "dataMax"]}
                tickLine={false}
                axisLine={false}
                tickCount={3}
                tickFormatter={(v) => formatDate(Number(v))}
              />
              <YAxis
                tickLine={false}
                axisLine={false}
                width={40}
                domain={trendYDomain(data)}
                tickFormatter={(v) => String(w(Number(v)))}
              />
              {band && (
                <ReferenceArea
                  y1={displayE1rm(band.lo)}
                  y2={displayE1rm(band.hi)}
                  fill="var(--color-bg-hover)"
                  fillOpacity={1}
                  ifOverflow="extendDomain"
                />
              )}
              <Area
                dataKey="y"
                stroke="none"
                fill="none"
                isAnimationActive={false}
              />
              <Line
                dataKey="y"
                type="monotone"
                stroke="var(--chart-mark)"
                strokeWidth={2}
                dot={{ r: 2.5, strokeWidth: 0, fill: "var(--chart-mark)" }}
                isAnimationActive={false}
              />
            </ComposedChart>
          </ChartContainer>
          <p className="mt-1 flex items-center gap-2 text-2xs text-soft">
            Sessions: {data.length}
            {band && (
              <HintTip title="Shaded band">
                Shaded = within 10% of your last-6 median (normal swing).
              </HintTip>
            )}
          </p>
        </div>
      ) : (
        <p className="mt-3 text-sm text-soft">
          {series.points.length > 0
            ? "One session so far. Log one more to draw a trend line."
            : series.flaggedSets.length > 0
              ? "No strength estimate for this one: your sets run past 10 reps, where the estimate stops being reliable."
              : "Log a set to start your trend."}
        </p>
      )}

      {pct != null && (
        <p
          className="mt-2 px-1 text-xs text-soft"
          data-testid="lift-percentile"
        >
          Your latest top set beats {pct}% of your sessions in the last 52 weeks
          (n={series.points.length}).
        </p>
      )}

      {hasDetails && (
        <>
          <Button
            variant="ghost"
            size="sm"
            className="mt-3"
            aria-expanded={details}
            onClick={() => setDetails((v) => !v)}
            data-testid="lift-details-toggle"
          >
            <CaretDown
              className={cn(
                "size-4 transition-transform duration-200",
                details && "rotate-180",
              )}
            />
            About the estimate
          </Button>
          <Collapse open={details}>
            <div className="mt-2 rounded-md bg-surface p-3">
              {series.flaggedSets.length > 0 && (
                <div data-testid="lift-not-used">
                  <p className="text-xs font-semibold text-soft">
                    Left out: more than 10 total reps
                  </p>
                  <ul className="mt-1">
                    {series.flaggedSets.slice(-5).map((f, i) => {
                      // Two equal sets in one session are common, and this
                      // list is read-only, so position is the identity.
                      const rowKey = `flagged-${i}`;
                      return (
                        <li key={rowKey} className="num text-xs text-soft">
                          {formatDate(f.at)}: {w(f.weightKg)} {unitLabel(unit)}{" "}
                          × {f.reps} ({f.totalReps} with reps in reserve)
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
              {series.noRirSets > 0 && (
                <p className="mt-2 text-xs text-soft">
                  {series.noRirSets} set{series.noRirSets === 1 ? "" : "s"} had
                  no RIR, so they were treated as 0 RIR (a lower bound).
                </p>
              )}
            </div>
          </Collapse>
        </>
      )}

      <EvidenceSheet
        open={why}
        onOpenChange={setWhy}
        title="How this is estimated"
        saw={
          <p className="num text-sm">
            {series.points.length} estimable session
            {series.points.length === 1 ? "" : "s"}
            {last
              ? `, latest ${w(displayE1rm(last.e1rm))} ${unitLabel(unit)}`
              : ""}
            .
          </p>
        }
        ruleId="C2c"
        rule="e1RM = load × 36 / (37 − (reps + RIR)), only for sets of 10 or fewer total reps. A change under 10% is normal swing. A firm stall check uses 7 comparable sessions; before that you get a best guess with a confidence percentage."
        tier={5}
        tierNote="Brzycki is a standard formula; RIR is an estimate (about ±1 rep), so treat e1RM as a trend signal, not a true max. The 7-session stall rule is untested on real logs, so it is labelled beta."
        flags={["Beta"]}
        confidence={verdict.kind === "status" ? verdict.score : null}
      />
    </div>
  );
}
