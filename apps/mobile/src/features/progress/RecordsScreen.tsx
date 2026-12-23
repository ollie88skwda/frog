import { useRouter } from "expo-router";
import { Trophy } from "phosphor-react-native";
import { useMemo } from "react";
import { useEngine, type RecordRow } from "../../engine";
import { Card, EmptyState, Row, Text } from "../../ui";
import { fmtWeight } from "./format";
import { ReportScreen } from "./ReportScreen";

const KIND: Record<string, string> = { e1rm: "Estimated max", weight: "Heaviest", reps: "Most reps in a set", "session-reps": "Most reps in a workout", volume: "Best set volume", "session-volume": "Best workout volume", time: "Longest time", distance: "Longest distance", pace: "Best pace" };

/** All-time records, grouped by exercise (best of each kind), newest first. */
export function RecordsScreen() {
  const router = useRouter();
  const { data } = useEngine("records.get", { limit: 20 });
  const unit = useEngine("today.get", {}).data?.units.weight ?? "kg";
  const groups = useMemo(() => {
    const m = new Map<string, { name: string; at: number; rows: RecordRow[] }>();
    for (const r of data?.records ?? []) { const g = m.get(r.exerciseId) ?? { name: r.exerciseName, at: 0, rows: [] }; g.rows.push(r); g.at = Math.max(g.at, r.at); m.set(r.exerciseId, g); }
    return [...m.entries()].sort((a, b) => b[1].at - a[1].at);
  }, [data]);
  const val = (r: RecordRow) => { const k: string = r.kind; return k === "reps" || k === "session-reps" ? `${r.reps ?? 0} reps` : k === "time" ? `${Math.round(r.valueKg ?? 0)} s` : k === "distance" ? `${Math.round(r.valueKg ?? 0)} m` : k === "pace" ? `${Math.round(r.valueKg ?? 0)} s/km` : `${fmtWeight(r.valueKg, unit)} ${unit}`; };
  return (
    <ReportScreen title="Records" testID="screen-records" backID="records-back">
      {!data ? null : groups.length === 0 ? <EmptyState icon={Trophy} title="No records yet" body="Your bests show up here once you log a few sessions." /> : (
        <>
          <Text tone="secondary">{data.total} records across {groups.length} exercises</Text>
          {groups.map(([id, g]) => (
            <Card key={id} padded={false} style={{ paddingHorizontal: 16 }}>
              <Row title={g.name} onPress={() => router.push(`/exercises/${id}` as never)} />
              {g.rows.map((r) => <Row key={r.kind} dense title={KIND[r.kind] ?? r.kind} right={<Text variant="bodyStrong" style={{ fontVariant: ["tabular-nums"] }}>{val(r)}</Text>} onPress={() => router.push({ pathname: "/history/[id]", params: { id: r.sessionId } })} />)}
            </Card>
          ))}
        </>
      )}
    </ReportScreen>
  );
}
