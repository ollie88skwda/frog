import { useMemo, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { BarChart } from "../charts/BarChart";
import { useEngine, type MonthlyReport, type YearReview } from "../../engine";
import { radius, useTheme } from "../../theme";
import { Card, Text } from "../../ui";
import { HBars } from "../charts/HBars";
import { BodyHeatMap } from "../charts/BodyHeatMap";
import { fmtVolume, monthLabel } from "./format";
import { regionSetsOf } from "./sections";

export function Slide({ title, testID, children }: { title: string; testID?: string; children: React.ReactNode }) {
  return (
    <View testID={testID}>
      <Card style={{ gap: 12 }}>
        <Text variant="label" tone="secondary" weight="semibold" style={{ textTransform: "uppercase", letterSpacing: 0.6 }}>{title}</Text>
        {children}
      </Card>
    </View>
  );
}
export function Big({ label, value }: { label: string; value: string }) {
  return <View style={{ flex: 1, minWidth: "45%", gap: 2 }}><Text variant="numLg">{value}</Text><Text variant="label" tone="secondary">{label}</Text></View>;
}
export function PickerRow<T extends string>({ items, value, onChange, tid }: { items: { key: T; label: string }[]; value: T; onChange: (k: T) => void; tid: string }) {
  const { c } = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} testID={tid} contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }} style={{ marginHorizontal: -20, flexGrow: 0 }}>
      {items.map((i) => (
        <Pressable key={i.key} testID={`${tid}-${i.key}`} accessibilityRole="tab" accessibilityState={{ selected: value === i.key }} onPress={() => onChange(i.key)}
          style={{ minHeight: 44, paddingHorizontal: 16, borderRadius: radius.full, justifyContent: "center", backgroundColor: value === i.key ? c.accentSelected : c.hover }}>
          <Text variant="label" weight={value === i.key ? "semibold" : "medium"} tone={value === i.key ? "accent" : "primary"}>{i.label}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

/** Distinct year-months with finished sessions, newest first (excluding the current open month). */
export function useActiveMonths(): { months: string[]; years: number[] } {
  const page = useEngine("history.page", { limit: 500 }).data;
  return useMemo(() => {
    const ms = new Set<string>();
    for (const r of page?.rows ?? []) { const d = new Date(r.startedAt); ms.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`); }
    const months = [...ms].sort().reverse();
    return { months, years: [...new Set(months.map((m) => Number(m.slice(0, 4))))] };
  }, [page]);
}

const dist = (cur: MonthlyReport["muscleSets"], prev: MonthlyReport["muscleSets"] | undefined) => {
  const a = regionSetsOf(cur), b = regionSetsOf(prev ?? []);
  const ta = Object.values(a).reduce((x, y) => x + y, 0) || 1, tb = Object.values(b).reduce((x, y) => x + y, 0) || 1;
  return (Object.keys(a) as (keyof typeof a)[]).filter((k) => a[k] > 0 || b[k] > 0).map((k) => ({ key: k, label: k[0]!.toUpperCase() + k.slice(1), v: (a[k] / ta) * 100, sub: prev ? `${Math.round((b[k] / tb) * 100)}% last month` : undefined }));
};

export function MonthlyBody({ month, units }: { month: string; units: "kg" | "lb" }) {
  const r = useEngine("report.monthly", { month }).data;
  if (!r) return null;
  if (r.sessions === 0) return <Text testID="monthly-empty" tone="secondary">No workouts logged in {monthLabel(month)}.</Text>;
  const days = new Set((r.trainingDays ?? []).map((d) => Number(d.slice(8))));
  const first = new Date(Number(month.slice(0, 4)), Number(month.slice(5)) - 1, 1);
  const dim = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const lead = (first.getDay() + 6) % 7;
  const cells = [...Array(lead).fill(0), ...Array.from({ length: dim }, (_, i) => i + 1)];
  return (
    <View style={{ gap: 12 }}>
      <Slide title="This month" testID="monthly-summary">
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 16 }}>
          <Big label="Workouts" value={String(r.sessions)} />
          <Big label="Sets" value={String(r.sets)} />
          <Big label="Volume" value={fmtVolume(r.volumeKg, units)} />
          <Big label="PRs" value={String(r.prCount)} />
        </View>
        {r.narrative.map((n) => <Text key={n} tone="secondary">{n}</Text>)}
      </Slide>
      {r.trend && r.trend.length > 1 ? <Trend trend={r.trend} units={units} /> : null}
      <Slide title="Personal records" testID="monthly-prs">
        <Text testID="monthly-pr-count" variant="heading">{r.prCount === 0 ? "No PRs this month." : `${r.prCount} new PR${r.prCount === 1 ? "" : "s"}`}</Text>
      </Slide>
      <Slide title="Training days" testID="monthly-calendar">
        <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
          {cells.map((d, i) => (
            <View key={i} style={{ width: `${100 / 7}%`, aspectRatio: 1, padding: 3 }}>
              {d ? <TrainCell day={d} on={days.has(d)} /> : null}
            </View>
          ))}
        </View>
        <Text tone="secondary">{days.size} training day{days.size === 1 ? "" : "s"}</Text>
      </Slide>
      <Slide title="Muscle split vs prior month" testID="monthly-distribution">
        {r.muscleSets.length ? <HBars testID="monthly-dist-chart" rows={dist(r.muscleSets, r.prevMuscleSets)} format={(v) => `${Math.round(v)}%`} /> : <Text tone="secondary">No muscle data this month.</Text>}
      </Slide>
      <Slide title="Top exercises" testID="monthly-top">
        {r.topExercises.length ? <HBars rows={r.topExercises.map((e) => ({ key: e.exerciseId, label: e.name, v: e.sets }))} format={(v) => `${v} sets`} /> : <Text tone="secondary">No exercises logged this month.</Text>}
      </Slide>
    </View>
  );
}
function Trend({ trend, units }: { trend: NonNullable<MonthlyReport["trend"]>; units: "kg" | "lb" }) {
  const [m, setM] = useState<"sets" | "volume" | "time">("volume");
  const val = (x: (typeof trend)[number]) => (m === "sets" ? x.sets : m === "time" ? x.durationMs : x.volumeKg);
  const fmt = (v: number) => (m === "sets" ? `${Math.round(v)} sets` : m === "time" ? `${Math.round(v / 360_000) / 10} h` : fmtVolume(v, units));
  return (
    <Slide title="Monthly trend" testID="monthly-trend">
      <PickerRow tid="monthly-metric" items={[{ key: "volume" as const, label: "Volume" }, { key: "sets" as const, label: "Sets" }, { key: "time" as const, label: "Time" }]} value={m} onChange={setM} />
      <BarChart testID="monthly-trend-chart" label={`Monthly ${m}`} height={110} format={fmt} bars={trend.map((x) => ({ key: x.month, v: val(x), label: monthLabel(x.month) }))} />
    </Slide>
  );
}
function TrainCell({ day, on }: { day: number; on: boolean }) {
  const { c } = useTheme();
  return (
    <View accessible accessibilityLabel={`Day ${day}${on ? ", trained" : ""}`} style={{ flex: 1, borderRadius: radius.sm, alignItems: "center", justifyContent: "center", backgroundColor: on ? c.accent : c.hover }}>
      <Text variant="caption" weight={on ? "bold" : "regular"} style={{ color: on ? c.onAccent : c.text2 }}>{day}</Text>
    </View>
  );
}

export function YearBody({ year, units }: { year: number; units: "kg" | "lb" }) {
  const r = useEngine("report.year", { year }).data as YearReview | undefined;
  if (!r) return null;
  if (r.sessions === 0) return <Text testID="year-empty" tone="secondary">No workouts logged in {year}.</Text>;
  const regions = regionSetsOf(r.regionSets ?? []);
  const rows = (Object.keys(regions) as (keyof typeof regions)[]).filter((k) => regions[k] > 0).sort((a, b) => regions[b] - regions[a]).map((k) => ({ key: k, label: k[0]!.toUpperCase() + k.slice(1), v: regions[k] }));
  return (
    <View style={{ gap: 12 }}>
      <Slide title={`${year} in numbers`} testID="year-summary">
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 16 }}>
          <Big label="Workouts" value={String(r.sessions)} />
          <Big label="Hours trained" value={String(Math.round(r.hoursTrained))} />
          <Big label="Volume" value={fmtVolume(r.volumeKg, units)} />
          <Big label="Sets" value={String(r.sets)} />
          <Big label="PRs" value={String(r.prCount)} />
        </View>
      </Slide>
      <Slide title="Most productive month" testID="year-top-month">
        <Text variant="heading">{r.bestMonth ? monthLabel(r.bestMonth) : "No workouts this year."}</Text>
      </Slide>
      <Slide title="Top muscle regions" testID="year-regions">
        {rows.length ? <>
          <HBars testID="year-regions-chart" rows={rows} format={(v) => `${v} sets`} />
          <BodyHeatMap regionSets={regions} />
        </> : <Text tone="secondary">No muscle data this year.</Text>}
      </Slide>
      <Slide title="Top exercises" testID="year-exercises">
        {r.topExercises.length ? <HBars rows={r.topExercises.map((e) => ({ key: e.exerciseId, label: e.name, v: e.sets }))} format={(v) => `${v} sets`} /> : <Text tone="secondary">No exercises this year.</Text>}
      </Slide>
      <Slide title="Longest streak" testID="year-streak">
        <Text variant="numLg">{r.streakWeeks} wk{r.streakWeeks === 1 ? "" : "s"}</Text>
        <Text tone="secondary">Consecutive weeks with at least one session.</Text>
      </Slide>
    </View>
  );
}

