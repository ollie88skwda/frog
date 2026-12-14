import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { useEngine, type FindingsView, type Finding, type ProgressRange, type ProgressView, type Units } from "../../engine";
import { radius, useTheme } from "../../theme";
import { Button, Card, Chip, DeltaChip, EmptyState, Row, Sheet, SparkRow, StatTile, Text } from "../../ui";
import { BarChart } from "../charts/BarChart";
import { BodyHeatMap, type Region } from "../charts/BodyHeatMap";
import { LineChart } from "../charts/LineChart";
import { fmtSets, fmtWeight, shortDate, values } from "./format";

type Over = Extract<ProgressView, { segment: "overview" }>;
type Str = Extract<ProgressView, { segment: "strength" }>;
export const RANGES: { value: ProgressRange; label: string }[] = [
  { value: "4w", label: "4 weeks" }, { value: "12w", label: "12 weeks" }, { value: "6m", label: "6 months" }, { value: "1y", label: "1 year" }, { value: "all", label: "All" },
];
const REGION: Record<string, Region> = {
  quads: "legs", hamstrings: "legs", glutes: "legs", adductors: "legs", "glute-med": "legs", calves: "legs", "hip-flexors": "legs", pecs: "chest", "upper-pecs": "chest", chest: "chest",
  "front-delts": "shoulders", "side-delts": "shoulders", "rear-delts": "shoulders", "rotator-cuff": "shoulders", lats: "back", "teres-major": "back", "mid-traps-rhomboids": "back", "upper-traps": "back", erectors: "back",
  biceps: "arms", "brachialis-brachioradialis": "arms", triceps: "arms", forearms: "arms", abs: "core",
};
export const regionSetsOf = (rows: { muscle: string; sets: number }[]): Record<Region, number> => {
  const out: Record<Region, number> = { chest: 0, back: 0, legs: 0, shoulders: 0, arms: 0, core: 0 };
  for (const r of rows) { const g = REGION[r.muscle]; if (g) out[g] += r.sets; }
  return out;
};
const name = (m: string) => m.replace(/-/g, " ").replace(/^./, (x) => x.toUpperCase());

export function useProgress<S extends "overview" | "strength" | "lab">(segment: S, range: ProgressRange) {
  return useEngine("progress.get", { segment, range }) as { data: Extract<ProgressView, { segment: S }> | undefined; error: unknown; refetch: () => void };
}

export function Tiles({ range, go }: { range: ProgressRange; go: (s: string) => void }) {
  const { data } = useProgress("overview", range);
  if (!data) return null;
  const to: Record<string, string> = { volume: "volume", sessions: "volume", bodyweight: "body", rir: "effort", lifts: "strength" };
  return (
    <View testID="progress-tiles" style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
      {data.tiles.map((t) => (
        <View key={t.id} style={{ width: "47.5%", flexGrow: 1 }}>
          <StatTile label={t.label} value={t.value} basis={t.deltaLabel ?? undefined}
            delta={t.delta != null ? <DeltaChip delta={t.delta} noise={1} basis={t.deltaLabel ?? ""} /> : undefined} onPress={to[t.id] ? () => go(to[t.id]!) : undefined} />
        </View>
      ))}
    </View>
  );
}

export function Strength({ range }: { range: ProgressRange }) {
  const { data } = useProgress("strength", range);
  const router = useRouter();
  const units = useEngine("today.get", {}).data?.units;
  if (!data || !units) return null;
  if (!data.lifts.length) return <EmptyState title="No lifts in this range" body="Log a weighted exercise twice to see its first strength read." />;
  return (
    <Card padded={false} style={{ paddingHorizontal: 16 }}>
      {data.lifts.map((l, i) => (
        <SparkRow key={l.exerciseId} title={l.name} sub={l.bestE1rmKg == null ? "needs 10 or fewer total reps" : l.stalled ? "stalled" : "best e1RM"} points={values(l.series)}
          value={`${fmtWeight(l.bestE1rmKg, units.weight)} ${units.weight}`} delta={l.deltaKg != null ? <DeltaChip delta={l.deltaKg} noise={1} unit={` ${units.weight}`} basis="over range" /> : undefined}
          onPress={() => router.push(`/exercises/${l.exerciseId}` as never)} />
      ))}
    </Card>
  );
}

export function Volume({ range }: { range: ProgressRange }) {
  const { data } = useProgress("overview", range);
  const { c } = useTheme();
  const [heat, setHeat] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  if (!data) return null;
  const sel = data.muscleSets.find((m) => m.muscle === open);
  return (
    <View style={{ gap: 12 }}>
      <Card>
        <Text variant="label" tone="secondary" style={{ marginBottom: 8 }}>Weekly volume</Text>
        <BarChart testID="progress-chart-1" label="Weekly volume" bars={data.weeklyVolume.map((p) => ({ key: String(p.t), v: p.v, label: `Week of ${shortDate(p.t)}` }))} format={(v) => `${Math.round(v / 100) / 10}k`} />
      </Card>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Chip label="List" selected={!heat} onPress={() => setHeat(false)} />
        <Chip label="Body map" selected={heat} onPress={() => setHeat(true)} />
      </View>
      {heat ? <Card><BodyHeatMap testID="progress-heatmap" regionSets={regionSetsOf(data.muscleSets)} /></Card> : (
        data.muscleSets.length === 0 ? <EmptyState title="No hard sets in this window" body="Working sets count. Warm-ups never do." /> :
        <Card padded={false} style={{ paddingHorizontal: 16 }}>
          {data.muscleSets.map((m) => (
            <Pressable key={m.muscle} accessibilityRole="button" accessibilityLabel={`${name(m.label)} ${fmtSets(m.sets)} sets, ${m.band}`} onPress={() => setOpen(m.muscle)} style={{ minHeight: 56, justifyContent: "center", gap: 6, paddingVertical: 8 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Text variant="bodyStrong">{name(m.label)}</Text>
                <Text variant="bodyStrong" style={{ fontVariant: ["tabular-nums"] }}>{fmtSets(m.sets)} sets</Text>
              </View>
              <View style={{ height: 8, borderRadius: radius.full, backgroundColor: c.hover }}>
                <View style={{ height: 8, borderRadius: radius.full, width: `${Math.min(100, (m.sets / ((m.target?.[1] ?? 20) * 1.2)) * 100)}%`, backgroundColor: m.band === "ok" ? c.chartMark : m.band === "high" ? c.attn : c.chart[1] }} />
              </View>
            </Pressable>
          ))}
        </Card>
      )}
      <Sheet visible={sel != null} onClose={() => setOpen(null)} title={sel ? name(sel.label) : ""}>
        {sel ? <>
          <Text>{fmtSets(sel.sets)} hard sets in this window.</Text>
          {sel.target ? <Text tone="secondary">Target band {sel.target[0]} to {sel.target[1]} sets a week. {sel.band === "low" ? "Below the band." : sel.band === "high" ? "Above the band." : "Inside the band."} A starting range, not a target.</Text> : null}
        </> : null}
        <Button label="Close" kind="ghost" onPress={() => setOpen(null)} />
      </Sheet>
    </View>
  );
}

export function Effort({ range }: { range: ProgressRange }) {
  const o = useProgress("overview", range).data;
  const { data } = useProgress("strength", range);
  if (!data) return null;
  const cov = o?.rirCoverage;
  return (
    <View style={{ gap: 12 }}>
      <Text tone="secondary" testID="effort-coverage">{cov?.coverage == null ? "No working sets in this range." : `RIR logged on ${Math.round(cov.coverage * 100)}% of ${cov.n} working sets`}</Text>
      {data.lifts.length === 0 ? <EmptyState title="Nothing to show" body="Log RIR on working sets and it appears here per lift." /> : (
        <Card padded={false} style={{ paddingHorizontal: 16 }}>
          {data.lifts.map((l) => (
            <Row key={l.exerciseId} title={l.name} sub="Last set RIR, oldest to newest" right={
              <Text variant="bodyStrong" style={{ fontVariant: ["tabular-nums"] }}>{(l.lastRirs ?? []).map((x) => (x == null ? "–" : String(Math.round(x * 10) / 10))).join("  ") || "–"}</Text>} />
          ))}
        </Card>
      )}
      <Text variant="caption" tone="secondary">RIR is an estimate, about ±1 rep. "–" means not logged.</Text>
    </View>
  );
}

export function Body({ units }: { units: Units }) {
  const { data } = useProgress("overview", "all");
  const meas = useEngine("measure.list", {}).data;
  const router = useRouter();
  if (!data || !meas) return null;
  const chrono = [...meas].filter((m) => m.deletedAt == null).sort((a, b) => a.measuredOn.localeCompare(b.measuredOn));
  const girth = (k: "waistCm" | "chestCm" | "bicepLCm" | "thighLCm") => chrono.map((m) => m[k]).filter((x): x is number => x != null);
  const bw = data.bodyweight;
  const last = bw[bw.length - 1]?.v ?? null;
  return (
    <View style={{ gap: 12 }}>
      <Card>
        <Text variant="label" tone="secondary" style={{ marginBottom: 8 }}>Bodyweight</Text>
        <LineChart testID="progress-chart-2" label="Bodyweight" points={bw.map((p) => ({ t: p.t, v: units.weight === "lb" ? p.v * 2.20462262 : p.v }))} format={(v) => `${Math.round(v * 10) / 10} ${units.weight}`} />
      </Card>
      <Card padded={false} style={{ paddingHorizontal: 16 }}>
        <SparkRow title="Bodyweight" sub={bw.length < 2 ? "need 2 entries" : `${bw.length} entries`} points={values(bw).slice(-20)} value={last == null ? "–" : `${fmtWeight(last, units.weight, 0.1)} ${units.weight}`} />
        {([["waistCm", "Waist"], ["chestCm", "Chest"], ["bicepLCm", "Biceps"], ["thighLCm", "Thigh"]] as const).map(([k, label]) => {
          const pts = girth(k);
          return <SparkRow key={k} title={label} sub={pts.length < 2 ? "need 2 entries" : `${pts.length} entries`} points={pts.slice(-20)} value={pts.length ? `${units.measurement === "in" ? Math.round((pts[pts.length - 1]! / 2.54) * 10) / 10 : pts[pts.length - 1]} ${units.measurement}` : "–"} />;
        })}
      </Card>
      <Button testID="measure-add-link" label="Log measurements" kind="ghost" onPress={() => router.push("/measures" as never)} />
    </View>
  );
}

export function Coach() {
  const cards = useEngine("today.get", {}).data?.coachCards ?? [];
  if (!cards.length) return <EmptyState title="No coach notes yet" body="Once you have a few sessions, last week's review and next-step suggestions show up here." />;
  return (
    <View style={{ gap: 12 }}>
      {cards.map((c) => (
        <Card key={c.id}>
          <Text variant="heading">{c.title}</Text>
          <Text tone="secondary">{c.body}</Text>
          {c.evidence ? <Text variant="caption" tone="secondary" style={{ marginTop: 4 }}>{c.evidence}</Text> : null}
        </Card>
      ))}
    </View>
  );
}

export function Lab() {
  const f = useEngine("findings.get", {}).data as FindingsView | undefined;
  const router = useRouter();
  const [open, setOpen] = useState<Finding | null>(null);
  const [first] = useState(0);
  void first;
  if (!f) return null;
  const empty = f.findings.length === 0;
  return (
    <View style={{ gap: 12 }}>
      {empty ? <EmptyState title="No findings yet" body={`Log a condition (sleep, carbs, stress) on a few sessions. ${f.sessionCount} of ${f.minSessions} sessions so far.`} /> : (
        <Card padded={false} style={{ paddingHorizontal: 16 }}>
          {f.findings.map((x) => (
            <Row key={x.id} title={x.title} sub={`${x.confidence} confidence · n=${x.sampleSize}`} onPress={() => setOpen(x)} />
          ))}
        </Card>
      )}
      {f.recommendations.map((r) => <Card key={r.id}><Text>{r.text}</Text></Card>)}
      <Card padded={false} style={{ paddingHorizontal: 16 }}>
        <Row title="Consistency calendar" onPress={() => router.push("/calendar" as never)} />
        <Row title="Monthly report" onPress={() => router.push("/reports/monthly")} />
        <Row title="Year in review" onPress={() => router.push("/reports/year")} />
      </Card>
      <Sheet visible={open != null} onClose={() => setOpen(null)} title={open?.title}>
        {open ? <>
          <Text testID="findings-sheet">{open.body}</Text>
          <Text tone="secondary">Confidence: {open.confidence}{open.evidenceLabel ? ` · ${open.evidenceLabel}` : ""} · n={open.sampleSize}</Text>
          <Text variant="caption" tone="secondary">Correlation, not causation: this only shows how your top sets lined up with a condition.</Text>
        </> : null}
        <Button label="Close" kind="ghost" onPress={() => setOpen(null)} />
      </Sheet>
    </View>
  );
}
void useMemo;
