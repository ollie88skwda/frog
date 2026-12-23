import { useRouter } from "expo-router";
import { CaretRight, Info } from "phosphor-react-native";
import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { useCall, useEngine, type CoachCard, type FindingsView, type Finding, type LiftVerdict, type ProgressRange, type ProgressView, type Units } from "../../engine";
import { radius, useTheme } from "../../theme";
import { Button, Card, Chip, DeltaChip, EmptyState, Row, Sheet, SparkRow, StatTile, Text } from "../../ui";
import { BarChart } from "../charts/BarChart";
import { BodyHeatMap, type Region } from "../charts/BodyHeatMap";
import { LineChart } from "../charts/LineChart";
import { InfoNote } from "../lessons/InfoTip";
import { evidenceRule } from "../settings/evidence-rules";
import { plainWords } from "../words";
import { fmtSets, fmtWeight, shortDate, values } from "./format";

type Over = Extract<ProgressView, { segment: "overview" }>;
type Str = Extract<ProgressView, { segment: "strength" }>;
export const RANGES: { value: ProgressRange; label: string }[] = [
  { value: "4w", label: "4 weeks" }, { value: "12w", label: "12 weeks" }, { value: "6m", label: "6 months" }, { value: "1y", label: "1 year" }, { value: "all", label: "All" }, { value: "block", label: "This block" },
];
const REGION: Record<string, Region> = {
  quads: "legs", hamstrings: "legs", glutes: "legs", adductors: "legs", "glute-med": "legs", calves: "legs", "hip-flexors": "legs", pecs: "chest", "upper-pecs": "chest", chest: "chest",
  "front-delts": "shoulders", "side-delts": "shoulders", "rear-delts": "shoulders", "rotator-cuff": "shoulders", lats: "back", "teres-major": "back", "mid-traps-rhomboids": "back", "upper-traps": "back", erectors: "back",
  biceps: "arms", "brachialis-brachioradialis": "arms", triceps: "arms", forearms: "arms", abs: "core",
};
export const regionSetsOf = (rows: { muscle: string; sets: number }[]): Record<Region, number> => {
  const out: Record<Region, number> = { chest: 0, back: 0, legs: 0, shoulders: 0, arms: 0, core: 0 };
  for (const r of rows) { const g = REGION[r.muscle] ?? (r.muscle in out ? r.muscle as Region : undefined); if (g) out[g] += r.sets; }
  return out;
};
export function Section({ title, testID, children }: { title: string; testID?: string; children: React.ReactNode }) {
  return (
    <View testID={testID}><Card style={{ gap: 12 }}>
      <Text variant="label" tone="secondary" weight="semibold" style={{ textTransform: "uppercase", letterSpacing: 0.6 }}>{title}</Text>
      {children}
    </Card></View>
  );
}
const name = (m: string) => m.replace(/-/g, " ").replace(/^./, (x) => x.toUpperCase());

export function useProgress<S extends "overview" | "strength" | "lab">(segment: S, range: ProgressRange) {
  return useEngine("progress.get", { segment, range }) as { data: Extract<ProgressView, { segment: S }> | undefined; error: unknown; refetch: () => void };
}

/** Where each tile drills to, and the web's explanation behind its "i" (web progress/sections.tsx). */
const TILE: Record<string, { go?: string; info: string[] }> = {
  hard_sets_7d: { go: "volume", info: ["Sets that were close to your limit, plus sets with no reps to spare logged, compared with the 7 days before. Warm-ups never count."] },
  sessions_7d: { info: ["Workouts logged in the last 7 days, compared with the 7 before."] },
  lifts_progressing: { go: "strength", info: ["A best guess per lift, with a confidence percentage that rises as you log more workouts with each lift."] },
  rir_logged: { go: "effort", info: ["How many of your sets have reps to spare filled in."] },
  bodyweight: { go: "body", info: ["Mean of your weigh-ins in the last 7 days, with the weekly rate of change. The average needs 4 weigh-ins."] },
  streak_weeks: { go: "lab", info: ["Consecutive weeks (Sunday start) with at least one workout."] },
};

export function Tiles({ range, go }: { range: ProgressRange; go: (s: string) => void }) {
  const { data } = useProgress("overview", range);
  if (!data) return null;
  return (
    <View testID="progress-tiles" style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
      {data.tiles.map((t) => {
        const meta = TILE[t.id];
        // For lifts progressing the engine sends the average confidence, not a change.
        const chip = t.delta == null ? undefined
          : t.id === "lifts_progressing" ? <ConfidencePill pct={Math.round(t.delta)} low={t.delta < 50} />
          : <DeltaChip delta={t.delta} noise={t.id === "sessions_7d" ? 0 : 1} basis={t.deltaLabel ?? ""} />;
        return (
          <View key={t.id} style={{ width: "47%", flexGrow: 1 }}>
            <StatTile label={plainWords(t.label)} value={t.value} basis={t.deltaLabel ? plainWords(t.deltaLabel) : undefined} delta={chip}
              info={meta ? <InfoNote testID={`tile-info-${t.id}`} title={plainWords(t.label)} lines={meta.info} /> : undefined} onPress={meta?.go ? () => go(meta.go!) : undefined} />
          </View>
        );
      })}
    </View>
  );
}

export function Strength({ range }: { range: ProgressRange }) {
  const { data } = useProgress("strength", range);
  const router = useRouter();
  const units = useEngine("today.get", {}).data?.units;
  const [why, setWhy] = useState<{ name: string; id: string; v: LiftVerdict } | null>(null);
  if (!data || !units) return null;
  if (!data.lifts.length) return <EmptyState title="No lifts in this time" body="Log a weighted exercise twice to see how it is going." />;
  return (
    <>
      <Text tone="secondary">The most you could probably lift once, worked out from your sets.</Text>
      <Card padded={false} style={{ paddingHorizontal: 16 }}>
        {data.lifts.map((l) => (
          <SparkRow key={l.exerciseId} title={l.name} sub={l.bestE1rmKg == null ? "needs a set of 10 reps or fewer" : l.stalled ? "stuck" : undefined} points={values(l.series)}
            value={l.bestE1rmKg == null ? "–" : `${fmtWeight(l.bestE1rmKg, units.weight)} ${units.weight}`} delta={l.deltaKg != null ? <DeltaChip delta={l.deltaKg} noise={1} unit={` ${units.weight}`} basis="over range" /> : undefined}
            glyph={l.verdict?.scorePct != null ? <ConfidencePill pct={l.verdict.scorePct} low={l.verdict.scoreLevel === "low"} onPress={() => setWhy({ name: l.name, id: l.exerciseId, v: l.verdict! })} /> : undefined}
            onPress={() => router.push(`/exercises/${l.exerciseId}` as never)} />
        ))}
      </Card>
      <Sheet visible={why != null} onClose={() => setWhy(null)} title={why ? `How sure is this about ${why.name}?` : ""}>
        {why ? <View testID="evidence-sheet" style={{ gap: 12 }}>
          <Text>{why.v.word}: {why.v.scorePct}% confident{why.v.scoreLevel === "low" ? ", so take it as a first guess" : ""}.</Text>
          {why.v.scoreBasis ? <Text tone="secondary">{why.v.scoreBasis}</Text> : null}
          {why.v.scoreRaise ? <><Text variant="label" tone="secondary" weight="semibold">What would raise it</Text><Text>{why.v.scoreRaise}</Text></> : null}
          {why.v.scoreFormula ? <Text variant="caption" tone="secondary">{why.v.scoreFormula}</Text> : null}
          <Text variant="caption" tone="secondary">Estimated max is the most you could probably lift once. It is worked out from your sets, give or take 1 rep. The percentage is a statistic on your own data, not a promise. A change under 10% reads as normal swing.</Text>
        </View> : null}
        <Button label="Close" kind="ghost" onPress={() => setWhy(null)} />
      </Sheet>
    </>
  );
}

function ConfidencePill({ pct, low, onPress }: { pct: number; low: boolean; onPress?: () => void }) {
  const { c } = useTheme();
  if (!onPress) return <View style={{ minHeight: 24, paddingHorizontal: 8, justifyContent: "center", borderRadius: radius.xs, backgroundColor: low ? c.attnSoft : c.accentSoft }}><Text variant="caption" weight="semibold" accessibilityLabel={`${pct}% confident`} style={{ color: low ? c.attn : c.accentText, fontVariant: ["tabular-nums"] }}>{pct}%</Text></View>;
  return (
    <Pressable testID="confidence-badge" accessibilityRole="button" accessibilityLabel={`${pct}% confident${low ? ", tentative" : ""}. Tap for evidence.`} onPress={onPress} style={{ minHeight: 44, minWidth: 48, paddingHorizontal: 8, alignItems: "center", justifyContent: "center", borderRadius: radius.sm, backgroundColor: low ? c.attnSoft : c.accentSoft }}>
      <Text variant="caption" weight="semibold" style={{ color: low ? c.attn : c.accentText, fontVariant: ["tabular-nums"] }}>{pct}%</Text>
    </Pressable>
  );
}

export function Volume({ range }: { range: ProgressRange }) {
  const { data } = useProgress("overview", range);
  const { c } = useTheme();
  const [heat, setHeat] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [note, setNote] = useState(false);
  if (!data) return null;
  const sel = data.muscleSets.find((m) => m.muscle === open);
  return (
    <View style={{ gap: 12 }}>
      {data.weeklyVolume.some((p) => p.v > 0) ? <Card>
        <Text variant="label" tone="secondary" style={{ marginBottom: 8 }}>Hard sets per week</Text>
        <BarChart testID="progress-chart-1" label="Hard sets per week" bars={data.weeklyVolume.map((p) => ({ key: String(p.t), v: p.v, label: `Week of ${shortDate(p.t)}` }))} format={(v) => `${fmtSets(v)} sets`} />
      </Card> : null}
      {data.notCounted && (data.notCounted.noRirSets > 0 || data.notCounted.unmapped > 0) ? (
        <Pressable testID="volume-note" accessibilityRole="button" accessibilityLabel="Some sets are not fully counted. Tap for details." onPress={() => setNote(true)} style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Info size={20} color={c.text2} /><Text variant="label" tone="secondary">Some sets not fully counted</Text>
        </Pressable>
      ) : null}
      <Text variant="heading" accessibilityRole="header" style={{ marginTop: 8 }}>Last 7 days</Text>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Chip label="List" selected={!heat} onPress={() => setHeat(false)} />
        <Chip label="Body map" selected={heat} onPress={() => setHeat(true)} />
      </View>
      {heat ? <Card><BodyHeatMap testID="progress-heatmap" regionSets={regionSetsOf(data.muscleSets)} /></Card> : (
        data.muscleSets.length === 0 ? <EmptyState title="No hard sets in the last 7 days" body="Working sets count. Warm-ups never do." /> :
        <Card padded={false} style={{ paddingHorizontal: 16 }}>
          {data.muscleSets.map((m) => (
            <Pressable key={m.muscle} accessibilityRole="button" accessibilityLabel={`${name(m.label)} ${fmtSets(m.sets)} sets, ${m.band}`} onPress={() => setOpen(m.muscle)} style={{ minHeight: 56, justifyContent: "center", gap: 8, paddingVertical: 8 }}>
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
      <Sheet visible={note} onClose={() => setNote(false)} title="Sets not fully counted">
        {data.notCounted && data.notCounted.noRirSets > 0 ? <Text>{Math.round(data.notCounted.noRirSets)} sets had no reps to spare filled in, so they count as hard.</Text> : null}
        {data.notCounted && data.notCounted.unmapped > 0 ? <Text>{Math.round(data.notCounted.unmapped)} sets on exercises with no muscle map are not shown.</Text> : null}
        <Button label="Close" kind="ghost" onPress={() => setNote(false)} />
      </Sheet>
      <Sheet visible={sel != null} onClose={() => setOpen(null)} title={sel ? name(sel.label) : ""}>
        {sel ? <>
          <Text>{fmtSets(sel.sets)} hard sets in this time.</Text>
          {sel.target ? <Text tone="secondary">Target band {sel.target[0]} to {sel.target[1]} sets a week. {sel.band === "low" ? "Below the band." : sel.band === "high" ? "Above the band." : "Inside the band."} A starting range, not a target.</Text> : null}
        </> : null}
        <Button label="Close" kind="ghost" onPress={() => setOpen(null)} />
      </Sheet>
    </View>
  );
}

type EffortOut = { coverage: number | null; n: number; lifts: { exerciseId: string; name: string; rirs: (number | null)[] }[] };
export function Effort({ range }: { range: ProgressRange }) {
  // The engine answers this in its own "effort" segment; the overview and strength ones carry no reps-left numbers.
  const data = (useEngine("progress.get", { segment: "effort" as never, range }).data as unknown as { extra: EffortOut } | undefined)?.extra;
  if (!data) return null;
  return (
    <View style={{ gap: 12 }}>
      {data.coverage == null ? null : <Text tone="secondary" testID="effort-coverage">{`You filled in reps to spare on ${Math.round(data.coverage * 100)}% of ${data.n} sets. Below: the last set of each recent workout, oldest first.`}</Text>}
      {data.lifts.length === 0 ? <EmptyState title="No sets in this time" body="Fill in To spare when you log a set and it shows here." /> : (
        <Card padded={false} style={{ paddingHorizontal: 16 }}>
          {data.lifts.map((l) => (
            <Row key={l.exerciseId} title={l.name} right={
              <Text variant="bodyStrong" style={{ fontVariant: ["tabular-nums"] }}>{l.rirs.map((x) => (x == null ? "–" : String(Math.round(x * 10) / 10))).join("  ") || "–"}</Text>} />
          ))}
        </Card>
      )}
      {data.lifts.length ? <Text variant="caption" tone="secondary">Reps to spare is your own guess, give or take 1. "–" means not logged.</Text> : null}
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
      {bw.length > 1 ? <Card>
        <Text variant="label" tone="secondary" style={{ marginBottom: 8 }}>Bodyweight</Text>
        <LineChart testID="progress-chart-2" label="Bodyweight" points={bw.map((p) => ({ t: p.t, v: units.weight === "lb" ? p.v * 2.20462262 : p.v }))} format={(v) => `${Math.round(v * 10) / 10} ${units.weight}`} />
      </Card> : null}
      <Card padded={false} style={{ paddingHorizontal: 16 }}>
        {bw.length > 1 ? null : <SparkRow title="Bodyweight" points={values(bw)} value={last == null ? "–" : `${fmtWeight(last, units.weight, 0.1)} ${units.weight}`} />}
        {([["waistCm", "Waist"], ["chestCm", "Chest"], ["bicepLCm", "Biceps"], ["thighLCm", "Thigh"]] as const).map(([k, label]) => {
          const pts = girth(k);
          return <SparkRow key={k} title={label} sub={pts.length < 2 ? undefined : `${pts.length} entries`} points={pts.slice(-20)} value={pts.length ? `${units.measurement === "in" ? Math.round((pts[pts.length - 1]! / 2.54) * 10) / 10 : pts[pts.length - 1]} ${units.measurement}` : "–"} />;
        })}
      </Card>
      {bw.length < 2 ? <Text variant="caption" tone="secondary">Two entries draw a line.</Text> : null}
      <Button testID="measure-add-link" label="Log measurements" kind="ghost" onPress={() => router.push("/measures" as never)} />
    </View>
  );
}

/** What a rule's cards share, said once when several lifts trip the same rule. */
const COACH_GROUP: Record<string, string> = { C15: "Back after a break", C14: "Time for a lighter week", C1: "Missed targets", C2: "Stalled lifts", C3: "Stalled lifts", "C2c-stall": "Stalled lifts", "C2c-progress": "Ready to progress", "C2c-overshoot": "Beating the target" };

/** Coach suggestions: one card per rule. Lifts that trip the same rule are rows in it, not a card each. */
export function Coach() {
  const { c } = useTheme();
  const call = useCall();
  const cards = useEngine("today.get", {}).data?.coachCards ?? [];
  const names = useEngine("exercise.list", {}).data ?? [];
  const [openId, setOpenId] = useState<string | null>(null);
  if (!cards.length) return <EmptyState title="No coach notes yet" body="Once you have a few workouts, last week's review and next-step suggestions show up here." />;
  const dismiss = (x: CoachCard) => call("coach.record", { input: { suggestionId: x.id, ruleId: x.ruleId, exerciseId: x.exerciseId, state: "dismissed", scope: "once", payload: null } });
  const nameOf = (x: CoachCard) => names.find((e) => e.id === x.exerciseId)?.name ?? x.title;
  const groups = new Map<string, CoachCard[]>();
  for (const x of cards) groups.set(x.ruleId, [...(groups.get(x.ruleId) ?? []), x]);
  const open = cards.find((x) => x.id === openId);
  return (
    <View style={{ gap: 12 }}>
      {[...groups].map(([rule, xs]) => xs.length === 1 ? (
        <Card key={rule}>
          <Text variant="heading">{nameOf(xs[0]!)}</Text>
          <Text>{plainWords(xs[0]!.title)}</Text>
          <Text tone="secondary">{plainWords(xs[0]!.body)}</Text>
          {xs[0]!.evidence ? <Text variant="caption" tone="secondary" style={{ marginTop: 4 }}>{xs[0]!.evidence}</Text> : null}
          <Button testID={`coach-dismiss-${xs[0]!.id}`} label="Dismiss" kind="ghost" onPress={() => dismiss(xs[0]!)} style={{ marginTop: 8, alignSelf: "flex-start" }} />
        </Card>
      ) : (
        <Card key={rule} style={{ gap: 4 }}>
          <Text variant="heading">{COACH_GROUP[rule] ?? "Same note, several lifts"}</Text>
          {evidenceRule(rule) ? <Text tone="secondary">{plainWords(evidenceRule(rule)!.plain)}</Text> : null}
          {xs.map((x) => <Row key={x.id} dense title={nameOf(x)} right={<CaretRight size={18} color={c.text2} />} onPress={() => setOpenId(x.id)} />)}
          <Button testID={`coach-dismiss-all-${rule}`} label={`Dismiss all ${xs.length}`} kind="ghost" onPress={() => xs.forEach(dismiss)} style={{ marginTop: 8, alignSelf: "flex-start" }} />
        </Card>
      ))}
      <Sheet visible={open != null} onClose={() => setOpenId(null)} title={open ? nameOf(open) : undefined}>
        {open ? <>
          <Text>{plainWords(open.title)}</Text>
          <Text tone="secondary">{plainWords(open.body)}</Text>
          {open.evidence ? <Text variant="caption" tone="secondary">{open.evidence}</Text> : null}
          <Button testID={`coach-dismiss-${open.id}`} full label="Dismiss" onPress={() => { dismiss(open); setOpenId(null); }} />
        </> : null}
        <Button label="Close" kind="ghost" onPress={() => setOpenId(null)} />
      </Sheet>
    </View>
  );
}

const ESTMAX = / estimated max$/;
export function Lab() {
  const f = useEngine("findings.get", {}).data as FindingsView | undefined;
  const [open, setOpen] = useState<Finding | null>(null);
  const [first] = useState(0);
  void first;
  if (!f) return null;
  const empty = f.findings.length === 0;
  return (
    <View style={{ gap: 12 }}>
      {f.findings.some((x) => ESTMAX.test(plainWords(x.title))) ? <Text tone="secondary">Lifts are judged by their estimated max.</Text> : null}
      {empty ? <EmptyState title="No findings yet" body={`Log a condition (sleep, carbs, stress) on a few workouts. ${f.sessionCount} of ${f.minSessions} workouts so far.`} /> : (
        <Card padded={false} style={{ paddingHorizontal: 16 }}>
          {f.findings.map((x) => (
            <Row key={x.id} title={plainWords(x.title).replace(ESTMAX, "")} sub={`${plainWords(x.body)} (${x.confidence} confidence)`} onPress={() => setOpen(x)} />
          ))}
        </Card>
      )}
      {f.recommendations.map((r) => <Card key={r.id}><Text>{plainWords(r.text)}</Text></Card>)}
      <Sheet visible={open != null} onClose={() => setOpen(null)} title={open ? plainWords(open.title) : undefined}>
        {open ? <ConditionDetail f={open} /> : null}
        <Button label="Close" kind="ghost" onPress={() => setOpen(null)} />
      </Sheet>
    </View>
  );
}

type CondDetail = { conditionName?: string; highMean?: number; lowMean?: number; pctDiff?: number; n?: { high: number; low: number }; split?: { cutoff?: number } };
const r1 = (n: number) => Math.round(n * 10) / 10;
/** Lab finding drill-down: what was compared (high vs low days), the two means, the sample, and the caveat. */
function ConditionDetail({ f }: { f: Finding }) {
  const d = f.detail as unknown as CondDetail;
  const isCond = f.kind === "condition" && d.highMean != null && d.lowMean != null;
  const max = Math.max(d.highMean ?? 0, d.lowMean ?? 0, 1);
  return (
    <View testID="findings-sheet" style={{ gap: 12 }}>
      <Text>{plainWords(f.body)}</Text>
      {isCond ? (
        <View testID="lab-condition-detail" style={{ gap: 8 }}>
          {([[`High ${d.conditionName}`, d.highMean!, d.n?.high], [`Low ${d.conditionName}`, d.lowMean!, d.n?.low]] as const).map(([label, v, n]) => (
            <View key={label} style={{ gap: 4 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}><Text>{label}{n != null ? ` · ${n} workouts` : ""}</Text><Text variant="bodyStrong" style={{ fontVariant: ["tabular-nums"] }}>{r1(v)}</Text></View>
              <Bar frac={v / max} />
            </View>
          ))}
          {d.split?.cutoff != null ? <Text variant="caption" tone="secondary">Split at {r1(d.split.cutoff)}: days above count as high.</Text> : null}
        </View>
      ) : null}
      <Text tone="secondary">Confidence: {f.confidence}{f.evidenceLabel ? ` · ${f.evidenceLabel}` : ""} · {f.sampleSize} workouts</Text>
      <Text variant="caption" tone="secondary">Correlation, not causation: this only shows how your top sets lined up with a condition.</Text>
    </View>
  );
}
function Bar({ frac }: { frac: number }) {
  const { c } = useTheme();
  return <View style={{ height: 8, borderRadius: radius.full, backgroundColor: c.hover }}><View style={{ height: 8, width: `${Math.max(2, frac * 100)}%`, borderRadius: radius.full, backgroundColor: c.chartMark }} /></View>;
}
void useMemo;
