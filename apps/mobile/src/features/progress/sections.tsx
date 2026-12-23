import { useRouter } from "expo-router";
import { CaretRight, Info } from "phosphor-react-native";
import { useState } from "react";
import { Pressable, useWindowDimensions, View } from "react-native";
import { useCall, useEngine, type CoachCard, type Finding, type FindingsView, type ProgressRange, type ProgressView } from "../../engine";
import { radius, useTheme } from "../../theme";
import { Button, Card, EmptyState, MenuRow, NavGroup, NavItem, Row, Segmented, Sheet, Text, useToast } from "../../ui";
import { ArrowRow } from "../charts/ArrowRow";
import { BarChart } from "../charts/BarChart";
import { BodyHeatMap, type Region } from "../charts/BodyHeatMap";
import { ChooseButton } from "../charts/ChooseButton";
import { HBars } from "../charts/HBars";
import { evidenceRule } from "../settings/evidence-rules";
import { plainWords } from "../words";
import { fmtNum, fmtSets, fmtWeight, shortDate } from "./format";
import { type LiftGroup, groupLifts } from "./lifts";
import { dismissLater, isDismissing, splitFindings } from "./logic";

export const RANGES: { value: ProgressRange; label: string }[] = [
  { value: "4w", label: "4 weeks" }, { value: "12w", label: "12 weeks" }, { value: "6m", label: "6 months" }, { value: "1y", label: "1 year" }, { value: "all", label: "All time" }, { value: "block", label: "This block" },
];
type RangeProps = { range: ProgressRange; onRange: (r: ProgressRange) => void };
const RangeButton = ({ range, onRange }: RangeProps) => <ChooseButton testID="progress-range" title="Time range" options={RANGES} value={range} onChange={onRange} />;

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
const name = (m: string) => m.replace(/-/g, " ").replace(/^./, (x) => x.toUpperCase());
const sentence = (s: string) => plainWords(s).replace(/^./, (x) => x.toUpperCase());

export function useProgress<S extends "overview" | "strength">(segment: S, range: ProgressRange) {
  return useEngine("progress.get", { segment, range }) as { data: Extract<ProgressView, { segment: S }> | undefined; error: unknown; refetch: () => void };
}

const GROUPS: [LiftGroup, string][] = [["up", "Going up"], ["holding", "Holding"], ["stuck", "Stuck"], ["unsure", "Too early"]];

/** All exercises: grouped by which way each is going. Confidence sits behind one row, not on every line. */
export function Strength({ range, onRange }: RangeProps) {
  const { data } = useProgress("strength", range);
  const router = useRouter();
  const units = useEngine("today.get", {}).data?.units;
  const [sure, setSure] = useState<"off" | "list" | string>("off");
  if (!data || !units) return null;
  const u = units.weight;
  const groups = groupLifts(data.lifts);
  const judged = data.lifts.filter((l) => l.verdict?.scorePct != null);
  const one = data.lifts.find((l) => l.exerciseId === sure);
  const change = (kg: number | null) => {
    if (kg == null) return undefined;
    const by = fmtWeight(Math.abs(kg), u);
    return by === "0" ? "No change" : `${kg > 0 ? "Up" : "Down"} ${by} ${u}`;
  };
  return (
    <>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
        <RangeButton range={range} onRange={onRange} />
        {data.lifts.length ? <Text variant="label" tone="secondary">Estimated max</Text> : null}
      </View>
      {data.lifts.length === 0 ? <EmptyState title="No exercises in this time" body="Log a weighted exercise twice to see how it is going." /> : null}
      {GROUPS.map(([k, title]) => groups[k].length ? (
        <NavGroup key={k} title={title} testID={`lifts-${k}`}>
          {groups[k].map((l) => (
            <NavItem key={l.exerciseId} testID={`lift-${l.exerciseId}`} title={l.name}
              sub={l.bestE1rmKg == null ? "Needs a set of 10 reps or fewer" : change(l.deltaKg)}
              value={l.bestE1rmKg == null ? "–" : `${fmtWeight(l.bestE1rmKg, u)} ${u}`}
              onPress={() => router.push({ pathname: "/exercises/[id]", params: { id: l.exerciseId } })} />
          ))}
        </NavGroup>
      ) : null)}
      <NavGroup>
        <NavItem testID="progress-segment-effort" title="RIR by exercise" onPress={() => router.push({ pathname: "/insights/[s]", params: { s: "effort" } })} />
        {judged.length ? <MenuRow testID="confidence-open" label="How sure is this?" onPress={() => setSure("list")} /> : null}
      </NavGroup>
      <Sheet visible={sure !== "off"} onClose={() => setSure("off")} title={one ? one.name : "How sure is this?"} scroll>
        {one?.verdict ? (
          <View testID="evidence-sheet" style={{ gap: 12 }}>
            <Text>{one.verdict.word}: {one.verdict.scorePct}% confident{one.verdict.scoreLevel === "low" ? ", so take it as a first guess" : ""}.</Text>
            {one.verdict.scoreBasis ? <Text tone="secondary">{plainWords(one.verdict.scoreBasis)}</Text> : null}
            {one.verdict.scoreRaise ? <><Text variant="label" tone="secondary" weight="semibold">What would raise it</Text><Text>{plainWords(one.verdict.scoreRaise)}</Text></> : null}
            {one.verdict.scoreFormula ? <Text variant="caption" tone="secondary">{one.verdict.scoreFormula}</Text> : null}
            <Text variant="caption" tone="secondary">The percentage is a statistic on your own data, not a promise.</Text>
            <Button label="All exercises" kind="ghost" onPress={() => setSure("list")} />
          </View>
        ) : (
          <NavGroup>
            {judged.map((l) => <MenuRow key={l.exerciseId} testID="confidence-badge" label={l.name} value={`${l.verdict!.scorePct}%`} onPress={() => setSure(l.exerciseId)} />)}
          </NavGroup>
        )}
      </Sheet>
    </>
  );
}

const SectionTitle = ({ children }: { children: string }) => <Text variant="heading" accessibilityRole="header">{children}</Text>;

/** Sets per muscle: this week first, then the trend, then the month by region. */
export function Volume({ range, onRange }: RangeProps) {
  const { data } = useProgress("overview", range);
  const { c } = useTheme();
  const [view, setView] = useState<"list" | "map">("list");
  const [off, setOff] = useState(0);
  const [note, setNote] = useState(false);
  const { data: stats } = useEngine("stats.get", { weekOffset: off });
  if (!data) return null;
  const total = data.tiles.find((t) => t.id === "hard_sets_7d");
  const before = total?.delta == null ? null : Number(total.value) - total.delta;
  const nc = data.notCounted;
  const trained = data.weeklyVolume.some((p) => p.v > 0);
  return (
    <View style={{ gap: 16 }}>
      <Segmented prefix="volume-view" value={view} onChange={setView} options={[{ value: "list", label: "List" }, { value: "map", label: "Body map" }]} />
      {view === "list" ? (
        <View style={{ gap: 8 }}>
          <SectionTitle>Last 7 days</SectionTitle>
          {total && data.muscleSets.length ? <Text testID="volume-total" tone="secondary">{fmtSets(Number(total.value))} hard sets{before == null ? "" : `, ${fmtSets(before)} the week before`}</Text> : null}
          {data.muscleSets.length === 0 ? <EmptyState title="No hard sets in the last 7 days" body="Working sets count. Warm-ups never do." /> : (
            <Card padded={false} style={{ paddingHorizontal: 16 }}>
              {data.muscleSets.map((m) => {
                const range = m.target ? `${m.target[0]}-${m.target[1]}` : "";
                const outside = m.band === "low" ? `Below ${range}` : m.band === "high" ? `Above ${range}` : null;
                return (
                  <View key={m.muscle} accessible accessibilityLabel={`${name(m.label)} ${fmtSets(m.sets)} sets${outside ? `, ${outside}` : ""}`} style={{ gap: 8, paddingVertical: 12 }}>
                    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                      <Text variant="bodyStrong" style={{ flex: 1 }}>{name(m.label)}</Text>
                      <Text variant="bodyStrong" style={{ fontVariant: ["tabular-nums"] }}>{fmtSets(m.sets)} sets</Text>
                    </View>
                    <View style={{ height: 8, borderRadius: radius.full, backgroundColor: c.hover }}>
                      <View style={{ height: 8, borderRadius: radius.full, width: `${Math.min(100, (m.sets / ((m.target?.[1] ?? 20) * 1.2)) * 100)}%`, backgroundColor: m.band === "ok" ? c.chartMark : m.band === "high" ? c.attn : c.chart[1] }} />
                    </View>
                    {outside ? <Text variant="caption" tone="secondary">{outside}</Text> : null}
                  </View>
                );
              })}
            </Card>
          )}
        </View>
      ) : stats ? (
        <Card style={{ gap: 12 }}>
          <ArrowRow testID="stats-week" prevLabel="Previous week" nextLabel="Next week" onPrev={() => setOff((o) => o - 1)} onNext={off < 0 ? () => setOff((o) => o + 1) : undefined}
            label={off === 0 ? "This week" : `${shortDate(stats.weekStart)} – ${shortDate(stats.weekEnd - 1)}`} />
          <BodyHeatMap testID="progress-heatmap" regionSets={regionSetsOf(stats.weekMuscles)} />
        </Card>
      ) : null}
      {trained ? (
        <Card style={{ gap: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
            <SectionTitle>Hard sets per week</SectionTitle>
            <RangeButton range={range} onRange={onRange} />
          </View>
          <BarChart testID="progress-chart-1" label="Hard sets per week" bars={data.weeklyVolume.map((p) => ({ key: String(p.t), v: p.v, label: `Week of ${shortDate(p.t)}` }))} format={(v) => `${fmtSets(v)} sets`} />
        </Card>
      ) : null}
      {stats?.distribution.length ? (
        <Card style={{ gap: 12 }}>
          <SectionTitle>Last 30 days by region</SectionTitle>
          <HBars testID="stats-dist-chart" rows={stats.distribution.map((r) => ({ key: r.region, label: r.label, v: r.sets, sub: `${fmtSets(r.prevSets)} sets the 30 days before` }))} format={(v) => `${fmtSets(v)} sets`} />
        </Card>
      ) : null}
      {nc && (nc.noRirSets > 0 || nc.unmapped > 0) ? (
        <Pressable testID="volume-note" accessibilityRole="button" accessibilityLabel="Some sets are not fully counted. Tap for details." onPress={() => setNote(true)} style={{ minHeight: 48, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, borderRadius: radius.md, backgroundColor: c.secondary }}>
          <Info size={20} color={c.text2} /><Text variant="label" style={{ flex: 1 }}>Some sets not fully counted</Text><CaretRight size={18} color={c.text2} />
        </Pressable>
      ) : null}
      <Sheet visible={note} onClose={() => setNote(false)} title="Sets not fully counted">
        {nc && nc.noRirSets > 0 ? <Text>{fmtNum(Math.round(nc.noRirSets))} sets had no RIR logged, so they count as hard.</Text> : null}
        {nc && nc.unmapped > 0 ? <Text>{fmtNum(Math.round(nc.unmapped))} sets on exercises with no muscle map are not shown.</Text> : null}
      </Sheet>
    </View>
  );
}

type EffortOut = { coverage: number | null; n: number; lifts: { exerciseId: string; name: string; rirs: (number | null)[] }[] };

export function Effort({ range, onRange }: RangeProps) {
  const router = useRouter();
  // The engine answers this in its own "effort" segment; the overview and strength ones carry no RIR numbers.
  const data = (useEngine("progress.get", { segment: "effort" as never, range }).data as unknown as { extra: EffortOut } | undefined)?.extra;
  if (!data) return null;
  return (
    <>
      <RangeButton range={range} onRange={onRange} />
      {data.coverage == null ? null : <Text tone="secondary" testID="effort-coverage">{`RIR filled in on ${Math.round(data.coverage * 100)}% of ${fmtNum(data.n)} sets`}</Text>}
      {data.lifts.length === 0 ? <EmptyState title="No sets in this time" body="Log RIR with a set and it shows here." /> : (
        <NavGroup title="RIR on the last set, newest right">
          {data.lifts.map((l) => (
            <NavItem key={l.exerciseId} testID={`effort-${l.exerciseId}`} title={l.name}
              sub={l.rirs.map((x) => (x == null ? "–" : String(Math.round(x * 10) / 10))).join(" · ") || "–"}
              onPress={() => router.push({ pathname: "/exercises/[id]", params: { id: l.exerciseId } })} />
          ))}
        </NavGroup>
      )}
    </>
  );
}

/** What a rule's cards share, said once when several exercises trip the same rule. */
const COACH_GROUP: Record<string, string> = { C15: "Back after a break", C14: "Time for a lighter week", C1: "Missed targets", C2: "Stalled exercises", C3: "Stalled exercises", "C2c-stall": "Stalled exercises", "C2c-progress": "Ready to progress", "C2c-overshoot": "Beating the target" };

/** Coach suggestions: one card per rule. The name opens the exercise; Dismiss is the small one, with Undo. */
export function Coach() {
  const { c } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const call = useCall();
  const all = useEngine("today.get", {}).data?.coachCards ?? [];
  const names = useEngine("exercise.list", { filter: { limit: 2000 } }).data ?? [];
  const [openId, setOpenId] = useState<string | null>(null);
  const [, redraw] = useState(0);
  const big = useWindowDimensions().fontScale > 1.35;
  const cards = all.filter((x) => !isDismissing(x.id));
  const dismiss = (xs: CoachCard[]) => {
    const undo = dismissLater(xs.map((x) => x.id), () => {
      try {
        for (const x of xs) call("coach.record", { input: { suggestionId: x.id, ruleId: x.ruleId, exerciseId: x.exerciseId, state: "dismissed", scope: "once", payload: null } });
      } catch (e) { toast(`Couldn't dismiss: ${(e as Error).message}. Try again.`); }
    });
    redraw((n) => n + 1);
    toast(xs.length > 1 ? `Dismissed ${xs.length}` : "Dismissed", () => { undo(); redraw((n) => n + 1); });
  };
  if (!cards.length) return <EmptyState title="No coach notes yet" body="Once you have a few workouts, last week's review and next-step suggestions show up here." />;
  const nameOf = (x: CoachCard) => names.find((e) => e.id === x.exerciseId)?.name ?? x.title;
  const openExercise = (id: string | null) => { if (id) router.push({ pathname: "/exercises/[id]", params: { id } }); };
  const groups = new Map<string, CoachCard[]>();
  for (const x of cards) groups.set(x.ruleId, [...(groups.get(x.ruleId) ?? []), x]);
  const open = cards.find((x) => x.id === openId);
  const head = (title: string, onPress: (() => void) | undefined, id: string, xs: CoachCard[]) => (
    <View style={{ flexDirection: big ? "column" : "row", alignItems: big ? "stretch" : "flex-start", gap: 8 }}>
      <Pressable accessibilityRole={onPress ? "button" : "header"} accessibilityLabel={title} disabled={!onPress} onPress={onPress} style={{ flex: big ? undefined : 1, minHeight: 48, flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Text variant="heading" style={{ flexShrink: 1 }}>{title}</Text>
        {onPress ? <CaretRight size={18} color={c.text2} /> : null}
      </Pressable>
      <Button testID={id} kind="ghost" label={xs.length > 1 ? `Dismiss all ${xs.length}` : "Dismiss"} onPress={() => dismiss(xs)} />
    </View>
  );
  return (
    <>
      {[...groups].map(([rule, xs]) => {
        const x = xs[0]!;
        return xs.length === 1 ? (
          <Card key={rule} style={{ gap: 8 }}>
            {head(nameOf(x), x.exerciseId ? () => openExercise(x.exerciseId) : undefined, `coach-dismiss-${x.id}`, xs)}
            {x.title === nameOf(x) ? null : <Text>{sentence(x.title)}</Text>}
            <Text tone="secondary">{sentence(x.body)}</Text>
            {x.evidence ? <Text variant="caption" tone="secondary">{x.evidence}</Text> : null}
          </Card>
        ) : (
          <Card key={rule} style={{ gap: 4 }}>
            {head(COACH_GROUP[rule] ?? "Same note, several exercises", undefined, `coach-dismiss-all-${rule}`, xs)}
            {evidenceRule(rule) ? <Text tone="secondary">{sentence(evidenceRule(rule)!.plain)}</Text> : null}
            {xs.map((y) => <Row key={y.id} dense title={nameOf(y)} right={<CaretRight size={18} color={c.text2} />} onPress={() => setOpenId(y.id)} />)}
          </Card>
        );
      })}
      <Sheet visible={open != null} onClose={() => setOpenId(null)} title={open ? nameOf(open) : undefined}>
        {open ? <>
          <Text>{sentence(open.title)}</Text>
          <Text tone="secondary">{sentence(open.body)}</Text>
          {open.evidence ? <Text variant="caption" tone="secondary">{open.evidence}</Text> : null}
          <NavGroup>
            <NavItem testID="coach-open-exercise" title="Open exercise" onPress={() => { setOpenId(null); openExercise(open.exerciseId); }} />
          </NavGroup>
          <Button testID={`coach-dismiss-${open.id}`} kind="ghost" full label="Dismiss" onPress={() => { setOpenId(null); dismiss([open]); }} />
        </> : null}
      </Sheet>
    </>
  );
}

/** Findings: how sleep, food and stress line up with the lifts. Strength verdicts live on All exercises. */
export function Findings() {
  const router = useRouter();
  const f = useEngine("findings.get", {}).data as FindingsView | undefined;
  const [open, setOpen] = useState<Finding | null>(null);
  if (!f) return null;
  const { conditions, waiting, ideas } = splitFindings(f);
  return (
    <>
      {conditions.length ? (
        <NavGroup title="Compared by estimated max">
          {conditions.map((x) => <NavItem key={x.id} testID={`finding-${x.id}`} title={sentence(x.title).replace(/ estimated max$/, "")} sub={`${sentence(x.body)} (${x.confidence} confidence)`} onPress={() => setOpen(x)} />)}
        </NavGroup>
      ) : null}
      {waiting.length ? (
        <Card padded={false} style={{ paddingHorizontal: 16 }}>
          {waiting.map((x) => <Row key={x.id} title={x.title} sub={sentence(x.body)} />)}
        </Card>
      ) : null}
      {ideas.length ? (
        <NavGroup title="Ideas" testID="findings-ideas">
          {ideas.map((r) => <NavItem key={r.id} testID={`finding-idea-${r.id}`} title={r.name} sub={sentence(r.text)} onPress={() => router.push({ pathname: "/exercises/[id]", params: { id: r.exerciseId } })} />)}
        </NavGroup>
      ) : null}
      {conditions.length || waiting.length || ideas.length ? null : <EmptyState title="No findings yet" body={f.sessionCount < f.minSessions ? `Log sleep, food or stress on a few workouts. ${f.sessionCount} of ${f.minSessions} workouts so far.` : "Log sleep, food or stress on a few workouts."} />}
      <Sheet visible={open != null} onClose={() => setOpen(null)} title={open ? sentence(open.title) : undefined} scroll>
        {open ? <ConditionDetail f={open} /> : null}
      </Sheet>
    </>
  );
}

type CondDetail = { conditionName?: string; highMean?: number; lowMean?: number; n?: { high: number; low: number }; split?: { cutoff?: number } };
const r1 = (n: number) => Math.round(n * 10) / 10;
/** What was compared (high vs low days), the two means, the sample, and the caveat. */
function ConditionDetail({ f }: { f: Finding }) {
  const d = f.detail as unknown as CondDetail;
  const isCond = f.kind === "condition" && d.highMean != null && d.lowMean != null;
  const max = Math.max(d.highMean ?? 0, d.lowMean ?? 0, 1);
  return (
    <View testID="findings-sheet" style={{ gap: 12 }}>
      <Text>{sentence(f.body)}</Text>
      {isCond ? (
        <View testID="lab-condition-detail" style={{ gap: 8 }}>
          {([[`High ${d.conditionName}`, d.highMean!, d.n?.high], [`Low ${d.conditionName}`, d.lowMean!, d.n?.low]] as const).map(([label, v, n]) => (
            <View key={label} style={{ gap: 4 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}><Text style={{ flex: 1 }}>{label}{n != null ? ` · ${n} workouts` : ""}</Text><Text variant="bodyStrong" style={{ fontVariant: ["tabular-nums"] }}>{r1(v)}</Text></View>
              <Bar frac={v / max} />
            </View>
          ))}
          {d.split?.cutoff != null ? <Text variant="caption" tone="secondary">Split at {r1(d.split.cutoff)}: days above count as high.</Text> : null}
        </View>
      ) : null}
      <Text tone="secondary">Confidence: {f.confidence} · {f.sampleSize} workouts</Text>
      <Text variant="caption" tone="secondary">Correlation, not causation: this only shows how your top sets lined up with a condition.</Text>
    </View>
  );
}
function Bar({ frac }: { frac: number }) {
  const { c } = useTheme();
  return <View style={{ height: 8, borderRadius: radius.full, backgroundColor: c.hover }}><View style={{ height: 8, width: `${Math.max(2, frac * 100)}%`, borderRadius: radius.full, backgroundColor: c.chartMark }} /></View>;
}
