// The longer view under Progress > Volume: sets over time, how the work splits
// across the body, and any past week on the body map. Lazy: it carries recharts.
import {
  distributionBetween,
  FIRST_WEEKDAY,
  MUSCLE_REGION_LABELS,
  MUSCLE_REGIONS,
  type MuscleByExercise,
  muscleDistribution,
  muscleLabel,
  type RecordsSessionInput,
  type StatsGranularity,
  type StatsOptions,
  type StatsRange,
  setsPerMuscle,
  toDisplayWeight,
  unitLabel,
  weekStart,
} from "@frog/core";
import { CaretLeft, CaretRight } from "@phosphor-icons/react";
import { useMemo, useState } from "react";
import {
  Bar as RechartsBar,
  BarChart as RechartsBarChart,
  XAxis,
  YAxis,
} from "recharts";
import { HumanBodyHeatmap } from "@/components/charts/human-body-heatmap";
import {
  type ChartConfig,
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { IconButton } from "@/components/ui/icon-button";
import { formatDuration } from "@/lib/format";
import { useRecordsData } from "@/lib/records-queries";
import { useUnit } from "@/lib/settings";
import { useLatestBodyweight } from "@/lib/stats-queries";
import { cn } from "@/lib/utils";
import { useVoice } from "@/lib/voice";
import { Pick } from "./pick";

const DAY = 24 * 60 * 60 * 1000;

const RANGE_LABELS: Record<StatsRange, string> = {
  "30d": "30 days",
  "3m": "3 months",
  "1y": "1 year",
  all: "All time",
};
const RANGES: StatsRange[] = ["30d", "3m", "1y", "all"];
const GRAN_LABELS: Record<StatsGranularity, string> = {
  week: "Weekly",
  month: "Monthly",
  year: "Yearly",
};
const GRANS: StatsGranularity[] = ["week", "month", "year"];

const monthDay = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
});
const monthShort = new Intl.DateTimeFormat(undefined, { month: "short" });

function bucketLabel(start: number, g: StatsGranularity): string {
  const d = new Date(start);
  if (g === "year") return String(d.getFullYear());
  if (g === "month") return monthShort.format(d);
  return monthDay.format(d);
}

// Compact y-axis ticks for weight volume (2 500 → "2.5k").
function compactNumber(v: number): string {
  if (v >= 1000) {
    const s = (v / 1000).toFixed(1).replace(/\.0$/, "");
    return `${s}k`;
  }
  return formatCount(v);
}

export default function VolumeTrends({
  history,
  muscleMap,
  now,
}: {
  history: RecordsSessionInput[];
  muscleMap: MuscleByExercise;
  now: number;
}) {
  const { unit } = useUnit();
  const includeWarmups = useRecordsData().data?.includeWarmups ?? false;
  const opts: StatsOptions = useMemo(
    () => ({ now, includeWarmups, firstWeekday: FIRST_WEEKDAY }),
    [now, includeWarmups],
  );
  const shared = { history, muscleMap, opts };
  return (
    <>
      <SetsPerMuscleSection {...shared} />
      <DistributionSection {...shared} unit={unit} />
      <WeekBodySection {...shared} />
    </>
  );
}

type SectionProps = {
  history: RecordsSessionInput[];
  muscleMap: MuscleByExercise;
  opts: StatsOptions;
};

function Section({
  title,
  children,
  right,
  testId,
}: {
  title: string;
  children: React.ReactNode;
  right?: React.ReactNode;
  testId?: string;
}) {
  return (
    <section
      className="mx-4 mt-6 rounded-md bg-surface p-4"
      data-testid={testId}
    >
      <div className="flex min-h-11 items-center justify-between gap-2 md:min-h-8">
        <h2 className="text-sm font-semibold">{title}</h2>
        {right}
      </div>
      <div className="mt-2">{children}</div>
    </section>
  );
}

const SETS_CONFIG = {
  sets: { label: "Total sets", color: "var(--chart-1)" },
} satisfies ChartConfig;

function SetsPerMuscleSection({ history, muscleMap, opts }: SectionProps) {
  const [range, setRange] = useState<StatsRange>("3m");
  const [gran, setGran] = useState<StatsGranularity>("week");
  const { t } = useVoice();

  const buckets = useMemo(
    () => setsPerMuscle(history, muscleMap, range, gran, opts),
    [history, muscleMap, range, gran, opts],
  );

  // Muscles present in the window, busiest first — the ranked breakdown.
  const breakdown = useMemo(() => {
    const totals = new Map<string, number>();
    for (const b of buckets)
      for (const [m, n] of Object.entries(b.counts))
        totals.set(m, (totals.get(m) ?? 0) + n);
    return [...totals.entries()].sort((a, b) => b[1] - a[1]);
  }, [buckets]);

  const chartData = useMemo(
    () =>
      buckets.map((b) => ({
        start: b.start,
        label: bucketLabel(b.start, gran),
        sets: Object.values(b.counts).reduce((a, n) => a + n, 0),
      })),
    [buckets, gran],
  );
  const labelOf = useMemo(
    () => new Map(chartData.map((b) => [b.start, b.label])),
    [chartData],
  );

  return (
    <Section title="Sets over time" testId="stats-sets-per-muscle">
      <div className="flex gap-2">
        <Pick
          options={RANGES}
          value={range}
          onChange={setRange}
          labels={RANGE_LABELS}
          label="Time range"
          testId="spm-range"
        />
        <Pick
          options={GRANS}
          value={gran}
          onChange={setGran}
          labels={GRAN_LABELS}
          label="Group by"
          testId="spm-gran"
        />
      </div>

      <p className="mt-3 text-2xs text-soft">Total sets per {gran}</p>
      <div className="mt-1">
        {chartData.length === 0 ? (
          <div
            className="flex h-44 items-center justify-center text-xs text-soft"
            data-testid="sets-per-muscle-chart"
          >
            {t("No data yet.", "No data yet. The frog refuses to speculate.")}
          </div>
        ) : (
          <ChartContainer
            config={SETS_CONFIG}
            className="h-44 w-full"
            data-testid="sets-per-muscle-chart"
          >
            <RechartsBarChart
              data={chartData}
              margin={{ top: 4, right: 4, left: 0, bottom: 0 }}
              accessibilityLayer
            >
              <XAxis
                dataKey="start"
                type="category"
                tickLine={false}
                axisLine={false}
                tickMargin={8}
                tickFormatter={(v) => labelOf.get(Number(v)) ?? ""}
              />
              <YAxis tickLine={false} axisLine={false} width={26} />
              <ChartTooltip
                cursor={false}
                content={
                  <ChartTooltipContent
                    labelFormatter={(_, payload) =>
                      bucketLabel(payload?.[0]?.payload?.start, gran)
                    }
                  />
                }
              />
              <RechartsBar
                dataKey="sets"
                fill="var(--color-sets)"
                maxBarSize={40}
              />
            </RechartsBarChart>
          </ChartContainer>
        )}
      </div>

      {breakdown.length > 0 && (
        <ul
          className="mt-3 [&>*+*]:mt-2"
          data-testid="sets-per-muscle-breakdown"
        >
          {breakdown.map(([m, n]) => (
            <li
              key={m}
              className="flex items-center justify-between px-3 py-2"
              data-testid={`spm-row-${m}`}
            >
              <span className="text-xs text-soft">{muscleLabel(m)}</span>
              <span className="num text-sm">{formatCount(n)}</span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

const DIST_CONFIG = {
  current: { label: "This period", color: "var(--chart-1)" },
  previous: { label: "Previous", color: "var(--color-text-secondary)" },
} satisfies ChartConfig;

function DistributionSection({
  history,
  muscleMap,
  opts,
  unit,
}: SectionProps & { unit: "kg" | "lb" }) {
  const [range, setRange] = useState<StatsRange>("30d");
  const bodyweightKg = useLatestBodyweight();
  const { current, previous } = useMemo(
    () => muscleDistribution(history, muscleMap, range, opts, bodyweightKg),
    [history, muscleMap, range, opts, bodyweightKg],
  );

  const chartData = useMemo(
    () =>
      MUSCLE_REGIONS.map((r) => ({
        region: MUSCLE_REGION_LABELS[r],
        current: toDisplayWeight(current.regionVolumeKg[r], unit),
        previous: toDisplayWeight(previous.regionVolumeKg[r], unit),
      })),
    [current, previous, unit],
  );

  const totals: Array<{
    label: string;
    cur: string;
    delta: number;
    formatDelta?: (n: number) => string;
  }> = [
    {
      label: "Workouts",
      cur: String(current.totals.workouts),
      delta: current.totals.workouts - previous.totals.workouts,
    },
    {
      label: "Duration",
      cur: formatDuration(current.totals.durationMs),
      delta: current.totals.durationMs - previous.totals.durationMs,
      formatDelta: formatDuration,
    },
    {
      label: "Volume",
      cur: `${toDisplayWeight(current.totals.volumeKg, unit)} ${unitLabel(unit)}`,
      delta:
        toDisplayWeight(current.totals.volumeKg, unit) -
        toDisplayWeight(previous.totals.volumeKg, unit),
    },
    {
      label: "Sets",
      cur: formatCount(current.totals.sets),
      delta: current.totals.sets - previous.totals.sets,
    },
  ];

  return (
    <Section
      title="Muscle split"
      testId="stats-distribution"
      right={
        <span className="text-2xs text-soft">
          vs previous {RANGE_LABELS[range].toLowerCase()}
        </span>
      }
    >
      <Pick
        options={RANGES}
        value={range}
        onChange={setRange}
        labels={RANGE_LABELS}
        label="Time range"
        testId="dist-range"
      />
      <div className="mt-3">
        <ChartContainer
          config={DIST_CONFIG}
          className="h-40 w-full"
          data-testid="distribution-chart"
        >
          <RechartsBarChart
            data={chartData}
            margin={{ top: 4, right: 4, left: 0, bottom: 0 }}
            accessibilityLayer
          >
            <XAxis
              dataKey="region"
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              interval={0}
            />
            {/* Note 7c: the grouped bars gain a real y-axis (kg/lb volume),
                compact-formatted so 2 500 reads as "2.5k". */}
            <YAxis
              tickLine={false}
              axisLine={false}
              width={30}
              tickFormatter={compactNumber}
            />
            <ChartTooltip cursor={false} content={<ChartTooltipContent />} />
            {/* Note 7a+b: the legend lives BELOW the plot (shadcn
                ChartLegendContent), so bar tops can never collide with the
                "This period"/"Previous" labels again. */}
            <ChartLegend content={<ChartLegendContent />} />
            <RechartsBar
              dataKey="current"
              fill="var(--color-current)"
              maxBarSize={40}
            />
            <RechartsBar
              dataKey="previous"
              fill="var(--color-previous)"
              maxBarSize={40}
            />
          </RechartsBarChart>
        </ChartContainer>
      </div>

      <ul className="mt-3 [&>*+*]:mt-2" data-testid="distribution-totals">
        {totals.map((t) => (
          <li
            key={t.label}
            className="flex items-center justify-between px-3 py-2"
            data-testid={`dist-total-${t.label.toLowerCase()}`}
          >
            <span className="text-xs text-soft">{t.label}</span>
            <span className="flex items-baseline gap-2">
              <span className="num text-sm">{t.cur}</span>
              <Delta value={t.delta} format={t.formatDelta} />
            </span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Delta({
  value,
  format = formatCount,
}: {
  value: number;
  format?: (n: number) => string;
}) {
  if (value === 0) return <span className="num text-2xs text-soft">±0</span>;
  const up = value > 0;
  return (
    <span className={cn("num text-2xs", up ? "text-pos" : "text-neg")}>
      {up ? "▲" : "▼"} {format(Math.abs(value))}
    </span>
  );
}

function WeekBodySection({ history, muscleMap, opts }: SectionProps) {
  const [offset, setOffset] = useState(1); // weeks back; this week is shown above
  const base = weekStart(opts.now, FIRST_WEEKDAY);
  // Half-day nudges keep the week boundaries right across a clock change.
  const from = weekStart(base - offset * 7 * DAY + DAY / 2, FIRST_WEEKDAY);
  const to = weekStart(from + 7 * DAY + DAY / 2, FIRST_WEEKDAY);
  const bodyweightKg = useLatestBodyweight();
  const { muscleSets } = useMemo(
    () => distributionBetween(history, muscleMap, from, to, opts, bodyweightKg),
    [history, muscleMap, from, to, opts, bodyweightKg],
  );
  return (
    <Section
      title="A past week"
      testId="stats-week-body"
      right={
        <span className="flex items-center gap-2">
          <IconButton
            onClick={() => setOffset((o) => o + 1)}
            title="Previous week"
            data-testid="week-prev"
          >
            <CaretLeft className="size-4" />
          </IconButton>
          <IconButton
            onClick={() => setOffset((o) => Math.max(0, o - 1))}
            disabled={offset === 0}
            title="Next week"
            data-testid="week-next"
          >
            <CaretRight className="size-4" />
          </IconButton>
        </span>
      }
    >
      <p className="num text-xs text-soft" data-testid="week-range">
        {monthDay.format(from)} – {monthDay.format(to - DAY)}
        {Object.values(muscleSets).every((n) => !n) && " · no sets logged"}
      </p>
      <HumanBodyHeatmap muscleSets={muscleSets} testId="week-heatmap" />
    </Section>
  );
}

// Fractional set counts: show the ".5" only when present.
function formatCount(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}
