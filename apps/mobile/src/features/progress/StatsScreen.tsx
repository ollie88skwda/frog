import { useRouter } from "expo-router";
import { CaretLeft, CaretRight } from "phosphor-react-native";
import { View } from "react-native";
import { useEngine } from "../../engine";
import { useState } from "react";
import { BarChart } from "../charts/BarChart";
import { BodyHeatMap } from "../charts/BodyHeatMap";
import { HBars } from "../charts/HBars";
import { Card, EmptyState, IconButton, Text } from "../../ui";
import { fmtSets, shortDate } from "./format";
import { regionSetsOf, Section } from "./sections";
import { ReportScreen } from "./ReportScreen";

/** Statistics: consistency, muscle distribution, sets per muscle (last 7 days), body view by week, favorite exercises. */
export function StatsScreen() {
  const router = useRouter();
  const [off, setOff] = useState(0);
  const { data: s } = useEngine("stats.get", { weekOffset: off });
  return (
    <ReportScreen title="Statistics" testID="screen-stats" backID="stats-back">
      {!s ? null : s.sessionCount === 0 ? <EmptyState title="Nothing to chart yet" body="Log a few workouts and your analytics show up here." /> : (
        <>
          <Section title="Consistency" testID="stats-consistency">
            <BarChart testID="consistency-bars" label="Sessions per week" bars={s.consistency.map((w) => ({ key: String(w.weekStart), v: w.sessions, label: `Week of ${shortDate(w.weekStart)}` }))} format={(v) => `${v} session${v === 1 ? "" : "s"}`} height={100} />
          </Section>
          <Section title="Sets per muscle, last 7 days" testID="stats-last7">
            {s.last7.length === 0 ? <Text tone="secondary">No hard sets in the last 7 days.</Text> : <HBars rows={s.last7.map((m) => ({ key: m.muscle, label: m.label, v: m.sets }))} format={(v) => `${fmtSets(v)} sets`} />}
          </Section>
          <Section title="Muscle distribution, last 30 days" testID="stats-distribution">
            {s.distribution.length === 0 ? <Text tone="secondary">No data yet.</Text> : <HBars testID="stats-dist-chart" rows={s.distribution.map((r) => ({ key: r.region, label: r.label, v: r.sets, sub: `${fmtSets(r.prevSets)} sets the 30 days before` }))} format={(v) => `${fmtSets(v)} sets`} />}
          </Section>
          <Section title="Body view by week" testID="stats-week">
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <IconButton testID="stats-week-prev" icon={CaretLeft} label="Previous week" onPress={() => setOff((o) => o - 1)} />
              <Text variant="bodyStrong" testID="stats-week-label">{off === 0 ? "This week" : `${shortDate(s.weekStart)} – ${shortDate(s.weekEnd - 1)}`}</Text>
              <IconButton testID="stats-week-next" icon={CaretRight} label="Next week" onPress={() => off < 0 && setOff((o) => o + 1)} />
            </View>
            <BodyHeatMap testID="stats-heatmap" regionSets={regionSetsOf(s.weekMuscles)} />
          </Section>
          <Section title="Favorite exercises" testID="stats-favorites">
            {s.favorites.length === 0 ? <Text tone="secondary">Nothing logged yet.</Text> : <HBars rows={s.favorites.map((f) => ({ key: f.exerciseId, label: f.name, v: f.sessions }))} format={(v) => `${v} sessions`} />}
          </Section>
          <Card onPress={() => router.push("/records")} label="All-time records" style={{ minHeight: 56, justifyContent: "center" }}><Text variant="bodyStrong">All-time records</Text></Card>
        </>
      )}
    </ReportScreen>
  );
}
