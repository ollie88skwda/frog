import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { View } from "react-native";
import { useEngine, type MonthlyReport, type YearReview } from "../../engine";
import { Card, EmptyState, NavGroup, NavItem, Page, Segmented, Text } from "../../ui";
import { ArrowRow } from "../charts/ArrowRow";
import { BarChart } from "../charts/BarChart";
import { BodyHeatMap } from "../charts/BodyHeatMap";
import { HBars } from "../charts/HBars";
import { fmtNum, fmtVolume, MONTHS, monthLabel, shortDate } from "./format";
import { neighbours, pickMonth } from "./logic";
import { regionSetsOf, useProgress } from "./sections";

type U = "kg" | "lb";

function Block({ title, testID, children }: { title?: string; testID?: string; children: React.ReactNode }) {
  return (
    <View testID={testID}>
      <Card style={{ gap: 12 }}>
        {title ? <Text variant="heading" accessibilityRole="header">{title}</Text> : null}
        {children}
      </Card>
    </View>
  );
}
function Big({ label, value, testID }: { testID?: string; label: string; value: string }) {
  return <View testID={testID} style={{ flexGrow: 1, minWidth: "45%", gap: 2 }}><Text variant="numLg">{value}</Text><Text variant="label" tone="secondary">{label}</Text></View>;
}
const Numbers = ({ children }: { children: React.ReactNode }) => <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 16 }}>{children}</View>;

/** Year-months with workouts, newest first. */
function useActiveMonths(): { months: string[]; years: number[]; loaded: boolean } {
  const page = useEngine("history.page", { limit: 2000 }).data;
  return useMemo(() => {
    const ms = new Set<string>();
    for (const r of page?.rows ?? []) { const d = new Date(r.startedAt); ms.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`); }
    const months = [...ms].sort().reverse();
    return { months, years: [...new Set(months.map((m) => Number(m.slice(0, 4))))], loaded: page != null };
  }, [page]);
}

/** Reports: one screen for a month or a year. */
export function ReportsScreen({ initial, month: asked }: { initial: "month" | "year"; month?: string }) {
  const [tab, setTab] = useState(initial);
  const [m, setM] = useState<string | null>(null);
  const [y, setY] = useState<number | null>(null);
  const { months, years, loaded } = useActiveMonths();
  const units = useEngine("today.get", {}).data?.units.weight ?? "kg";
  const now = new Date();
  const month = m ?? pickMonth(asked, months, `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`);
  const year = y ?? years[0];
  const mn = month ? neighbours(months, month) : {};
  const yn = year ? neighbours(years, year) : {};
  return (
    <Page fallback="/progress" title="Reports" testID={tab === "month" ? "screen-monthly" : "screen-year"} backID="reports-back">
      {!loaded ? null : months.length === 0 ? (
        <EmptyState title="No workouts yet" body="Finish a workout to see this month." />
      ) : (
        <>
          <Segmented prefix="reports" value={tab} onChange={setTab} options={[{ value: "month", label: "Month" }, { value: "year", label: "Year" }]} />
          {tab === "month" && month ? (
            <>
              <ArrowRow testID="monthly-picker" label={monthLabel(month)} prevLabel="Earlier month" nextLabel="Later month"
                onPrev={mn.older ? () => setM(mn.older!) : undefined} onNext={mn.newer ? () => setM(mn.newer!) : undefined} />
              <MonthlyBody month={month} units={units} />
            </>
          ) : null}
          {tab === "year" && year ? (
            <>
              <ArrowRow testID="year-picker" label={String(year)} prevLabel="Earlier year" nextLabel="Later year"
                onPrev={yn.older ? () => setY(yn.older!) : undefined} onNext={yn.newer ? () => setY(yn.newer!) : undefined} />
              <YearBody year={year} units={units} />
            </>
          ) : null}
          <Consistency />
        </>
      )}
    </Page>
  );
}

/** Workouts per week over the last 12 weeks (was on Statistics). */
function Consistency() {
  const s = useEngine("stats.get", { weekOffset: 0 }).data;
  const week = useProgress("overview", "12w").data?.tiles.find((t) => t.id === "sessions_7d");
  if (!s || !s.consistency.length) return null;
  const avg = s.consistency.reduce((a, w) => a + w.sessions, 0) / s.consistency.length;
  return (
    <Block title="Workouts per week" testID="stats-consistency">
      {week ? <Text tone="secondary" testID="workouts-7d">{`${week.value} workout${week.value === "1" ? "" : "s"} in the last 7 days${week.delta == null ? "" : `, ${fmtNum(Number(week.value) - week.delta)} the 7 days before`}`}</Text> : null}
      <BarChart testID="consistency-bars" label="Workouts per week" height={100} summary={{ value: `${fmtNum(avg)} a week`, label: `Last ${s.consistency.length} weeks` }}
        bars={s.consistency.map((w) => ({ key: String(w.weekStart), v: w.sessions, label: `Week of ${shortDate(w.weekStart)}` }))} format={(v) => `${v} workout${v === 1 ? "" : "s"}`} />
    </Block>
  );
}

const share = (cur: MonthlyReport["muscleSets"], prev: MonthlyReport["muscleSets"] | undefined, prevName: string) => {
  const a = regionSetsOf(cur), b = regionSetsOf(prev ?? []);
  const ta = Object.values(a).reduce((x, y) => x + y, 0) || 1, tb = Object.values(b).reduce((x, y) => x + y, 0);
  return (Object.keys(a) as (keyof typeof a)[]).filter((k) => a[k] > 0 || b[k] > 0).map((k) => ({ key: k, label: k[0]!.toUpperCase() + k.slice(1), v: (a[k] / ta) * 100, sub: tb ? `${prevName}: ${Math.round((b[k] / tb) * 100)}%` : undefined }));
};

function MonthlyBody({ month, units }: { month: string; units: U }) {
  const router = useRouter();
  const r = useEngine("report.monthly", { month }).data;
  if (!r) return null;
  if (r.sessions === 0) return <Text testID="monthly-empty" tone="secondary">No workouts logged in {monthLabel(month)}.</Text>;
  const dates = [...new Set((r.trainingDays ?? []).map((d) => Number(d.slice(8))))].sort((a, b) => a - b);
  const days = dates.length;
  const prevName = MONTHS[(Number(month.slice(5)) + 10) % 12]!;
  return (
    <>
      <Block testID="monthly-summary">
        <Numbers>
          <Big label="Workouts" value={fmtNum(r.sessions)} />
          <Big label="Sets" value={fmtNum(r.sets)} />
          <Big label="Volume" value={fmtVolume(r.volumeKg, units)} />
          <Big testID="monthly-pr-count" label="Records" value={fmtNum(r.prCount)} />
        </Numbers>
      </Block>
      {r.trend && r.trend.length > 1 ? <Trend trend={r.trend} units={units} /> : null}
      {days ? (
        <NavGroup>
          <NavItem testID="monthly-calendar" title={`${days} training day${days === 1 ? "" : "s"}`} sub={`${monthLabel(month).split(" ")[0]} ${dates.join(", ")}`} onPress={() => router.push({ pathname: "/calendar", params: { month } })} />
        </NavGroup>
      ) : null}
      <Block title="Muscle split" testID="monthly-distribution">
        {r.muscleSets.length ? <HBars testID="monthly-dist-chart" rows={share(r.muscleSets, r.prevMuscleSets, prevName)} format={(v) => `${Math.round(v)}%`} /> : <Text tone="secondary">No muscle data this month.</Text>}
      </Block>
      <Block title="Top exercises" testID="monthly-top">
        {r.topExercises.length ? <HBars rows={r.topExercises.map((e) => ({ key: e.exerciseId, label: e.name, v: e.sets }))} format={(v) => `${v} sets`} /> : <Text tone="secondary">No exercises logged this month.</Text>}
      </Block>
    </>
  );
}

function Trend({ trend, units }: { trend: NonNullable<MonthlyReport["trend"]>; units: U }) {
  const [m, setM] = useState<"volume" | "sets" | "time">("volume");
  const val = (x: (typeof trend)[number]) => (m === "sets" ? x.sets : m === "time" ? x.durationMs : x.volumeKg);
  const fmt = (v: number) => (m === "sets" ? `${fmtNum(Math.round(v))} sets` : m === "time" ? `${fmtNum(v / 3_600_000)} h` : fmtVolume(v, units));
  return (
    <Block title="Month by month" testID="monthly-trend">
      <Segmented prefix="monthly-metric" value={m} onChange={setM} options={[{ value: "volume", label: "Volume" }, { value: "sets", label: "Sets" }, { value: "time", label: "Time" }]} />
      <BarChart testID="monthly-trend-chart" label={`Monthly ${m}`} height={110} format={fmt} bars={trend.map((x) => ({ key: x.month, v: val(x), label: monthLabel(x.month) }))} />
    </Block>
  );
}

function YearBody({ year, units }: { year: number; units: U }) {
  const r = useEngine("report.year", { year }).data as YearReview | undefined;
  const stats = useEngine("stats.get", { weekOffset: 0 }).data;
  if (!r) return null;
  if (r.sessions === 0) return <Text testID="year-empty" tone="secondary">No workouts logged in {year}.</Text>;
  return (
    <>
      <Block testID="year-summary">
        <Numbers>
          <Big label="Workouts" value={fmtNum(r.sessions)} />
          <Big label="Hours trained" value={fmtNum(Math.round(r.hoursTrained))} />
          <Big label="Volume" value={fmtVolume(r.volumeKg, units)} />
          <Big label="Sets" value={fmtNum(r.sets)} />
          <Big label="Records" value={fmtNum(r.prCount)} />
          <Big testID="year-streak" label="Longest streak" value={`${r.streakWeeks} week${r.streakWeeks === 1 ? "" : "s"}`} />
          {r.bestMonth ? <Big testID="year-top-month" label="Best month" value={MONTHS[Number(r.bestMonth.slice(5)) - 1]!} /> : null}
        </Numbers>
      </Block>
      <Block title="Muscle regions" testID="year-regions">
        {r.regionSets?.length ? <BodyHeatMap regionSets={regionSetsOf(r.regionSets)} /> : <Text tone="secondary">No muscle data this year.</Text>}
      </Block>
      <Block title="Top exercises" testID="year-exercises">
        {r.topExercises.length ? <HBars rows={r.topExercises.map((e) => ({ key: e.exerciseId, label: e.name, v: e.sets }))} format={(v) => `${v} sets`} /> : <Text tone="secondary">No exercises this year.</Text>}
      </Block>
      {stats?.favorites.length ? (
        <Block title="Most trained, all time" testID="stats-favorites">
          <HBars rows={stats.favorites.map((f) => ({ key: f.exerciseId, label: f.name, v: f.sessions }))} format={(v) => `${v} workout${v === 1 ? "" : "s"}`} />
        </Block>
      ) : null}
    </>
  );
}
