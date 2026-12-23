import { useRouter } from "expo-router";
import { CaretRight, ShareNetwork, Trophy } from "phosphor-react-native";
import { useMemo, useState } from "react";
import { View } from "react-native";
import { useEngine, type RecordRow } from "../../engine";
import { useTheme } from "../../theme";
import { Card, EmptyState, IconButton, Page, Row, SearchField, Sheet, Text } from "../../ui";
import { RecordsShare } from "../share/RecordsShare";
import { fmtNum, fmtWeight } from "./format";

const KIND: Record<string, string> = { e1rm: "Estimated max", weight: "Heaviest", reps: "Most reps in a set", "session-reps": "Most reps in a workout", volume: "Best set volume", "session-volume": "Best workout volume", time: "Longest time", distance: "Longest distance", pace: "Best pace" };
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

/** All-time records, one card per exercise (best of each kind), newest first. */
export function RecordsScreen() {
  const { c } = useTheme();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [share, setShare] = useState(false);
  const { data } = useEngine("records.get", { limit: 20 });
  const unit = useEngine("today.get", {}).data?.units.weight ?? "kg";
  const groups = useMemo(() => {
    const m = new Map<string, { name: string; at: number; rows: RecordRow[] }>();
    for (const r of data?.records ?? []) { const g = m.get(r.exerciseId) ?? { name: r.exerciseName, at: 0, rows: [] }; g.rows.push(r); g.at = Math.max(g.at, r.at); m.set(r.exerciseId, g); }
    return [...m.entries()].sort((a, b) => b[1].at - a[1].at);
  }, [data]);
  const query = q.trim().toLowerCase();
  const shown = groups.filter(([, g]) => g.name.toLowerCase().includes(query));
  const val = (r: RecordRow) => {
    const k: string = r.kind;
    const v = r.valueKg ?? 0;
    return k === "reps" || k === "session-reps" ? `${fmtNum(r.reps ?? 0)} reps` : k === "time" ? mmss(v) : k === "distance" ? `${fmtNum(Math.round(v))} m` : k === "pace" ? `${mmss(v)} /km` : `${fmtWeight(r.valueKg, unit)} ${unit}`;
  };
  const caret = <CaretRight size={18} color={c.text2} />;
  return (
    <Page fallback="/progress" title="Records" testID="screen-records" backID="records-back"
      right={groups.length ? <IconButton testID="records-share-open" icon={ShareNetwork} label="Share your records" onPress={() => setShare(true)} /> : undefined}>
      {!data ? null : groups.length === 0 ? <EmptyState icon={Trophy} title="No records yet" body="Your bests show up here once you log a few workouts." /> : (
        <>
          <SearchField testID="records-search" value={q} onChangeText={setQ} placeholder="Find an exercise" />
          {query ? null : <Text tone="secondary">{fmtNum(data.total)} records across {groups.length} exercise{groups.length === 1 ? "" : "s"}</Text>}
          {shown.length === 0 ? <Text tone="secondary">No records for &ldquo;{q.trim()}&rdquo;.</Text> : null}
          {shown.map(([id, g]) => (
            <Card key={id} padded={false} style={{ paddingHorizontal: 16 }}>
              <View testID={`records-exercise-${id}`}><Row title={g.name} right={caret} onPress={() => router.push({ pathname: "/exercises/[id]", params: { id } })} /></View>
              {g.rows.map((r) => (
                <Row key={r.kind} dense title={KIND[r.kind] ?? r.kind} onPress={() => router.push({ pathname: "/history/[id]", params: { id: r.sessionId } })}
                  right={<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><Text variant="bodyStrong" style={{ fontVariant: ["tabular-nums"] }}>{val(r)}</Text>{caret}</View>} />
              ))}
            </Card>
          ))}
        </>
      )}
      <Sheet visible={share} onClose={() => setShare(false)} title="Share your records" scroll>
        {share ? <RecordsShare /> : null}
      </Sheet>
    </Page>
  );
}
