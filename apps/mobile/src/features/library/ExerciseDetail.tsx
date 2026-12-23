"use no memo";
import { plainWords } from "../words";
import { useRouter } from "expo-router";
import { CaretDown, CaretRight, CaretUp, DotsThree, Star } from "phosphor-react-native";
import { type ComponentProps, useMemo, useState } from "react";
import { Image } from "expo-image";
import { Pressable, View } from "react-native";
import { useCall, useEngine } from "../../engine";
import { useTheme } from "../../theme";
import { LineChart } from "../charts/LineChart";
import { Button, confirmDestructive, EmptyState, IconButton, MenuRow, NavGroup, NavItem, Page, Segmented, Sheet, Switch2, Text, useToast } from "../../ui";
import { displayWeight, setName } from "../history/format";
import { fmtWeight, useWeightUnit } from "../plan/format";
import { Block, useAttempt } from "../plan/parts";
import { MachineAttachSheet } from "../machines/MachineAttach";
import { askBeforeSplit } from "./sides";
import { equipLabel, muscleLabel, typeLabel } from "./taxonomy";

type Tab = "summary" | "history" | "howto";
type Metric = "e1rm" | "volume" | "weight" | "reps";
const METRICS = [["e1rm", "Estimated max"], ["volume", "Volume"], ["weight", "Top weight"], ["reps", "Top reps"]] as const;
const StarOn = (p: ComponentProps<typeof Star>) => <Star {...p} weight="fill" />;
/** "108899.5 lbs" reads as "108,900 lb": whole numbers past a thousand, with separators. */
export const bigNumbers = (s: string) => s.replace(/\d{4,}(\.\d+)?/g, (n) => String(Math.round(Number(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ","));

export function ExerciseDetailScreen({ id }: { id: string }) {
  const router = useRouter();
  const { c } = useTheme();
  const call = useCall();
  const toast = useToast();
  const attempt = useAttempt();
  const u = useWeightUnit();
  const d = useEngine("exercise.detail", { id }).data;
  const [tab, setTab] = useState<Tab>("summary");
  const [menu, setMenu] = useState(false);
  const [machine, setMachine] = useState(false);
  const [metric, setMetric] = useState<Metric>("e1rm");
  const [metricMenu, setMetricMenu] = useState(false);
  const [setRecs, setSetRecs] = useState(false);
  const [sure, setSure] = useState(false);
  // The same verdict Progress shows, over its default range.
  const progress = useEngine("progress.get", { segment: "strength", range: "12w" }).data;
  const mediaUrl = useEngine("media.url", { path: d?.exercise.mediaPath ?? "" }).data ?? null;
  const series = useMemo(() => {
    if (!d) return [];
    // Rounded like the records below it, so the same lift never shows two numbers.
    if (metric === "e1rm") return d.e1rmSeries.map((p) => ({ t: p.t, v: displayWeight(p.kg, u) }));
    if (metric === "volume") return d.volumeSeries.map((p) => ({ t: p.t, v: u === "lb" ? p.kg * 2.2046226 : p.kg }));
    const pts = d.history.slice().reverse().map((h) => {
      const vals = h.sets.map((s) => (metric === "weight" ? s.weightKg : s.reps)).filter((x): x is number => x != null);
      return vals.length ? { t: h.startedAt, v: metric === "weight" ? displayWeight(Math.max(...vals), u) : Math.max(...vals) } : null;
    });
    return pts.filter((x): x is { t: number; v: number } => x != null);
  }, [d, metric, u]);
  if (!d) return <Page fallback="/plan" testID="screen-exercise-detail" title="Exercise"><EmptyState title="Exercise not found" body="It may have been archived." /></Page>;
  const e = d.exercise;
  // Timed and distance exercises have records but no weight or reps to chart.
  const charted = d.history.some((h) => h.sets.some((s) => s.reps != null || s.weightKg != null));
  const verdict = progress?.segment === "strength" ? progress.lifts.find((l) => l.exerciseId === e.id)?.verdict : undefined;
  /** A record carries the start time of the workout that set it. */
  const workoutAt = (at: number) => d.history.find((h) => h.startedAt === at)?.sessionId;
  const own = e.isCustom && e.ownerId !== null;
  const copyIt = () => {
    setMenu(false);
    const copy = attempt(() => call("exercise.fork", { id: e.id, patch: { name: `${e.name} (copy)` } }), "Couldn't make a copy.");
    if (!copy) return;
    router.replace(`/exercises/${copy.id}`);
    router.push({ pathname: "/exercises/edit", params: { id: copy.id } });
  };
  /** Built-in exercises are read-only: like More settings in a workout, the change goes on a private copy that stands in for it. */
  const setSides = (laterality: string) => {
    if (laterality === e.laterality) return;
    askBeforeSplit(call, e.id, laterality, () =>
      attempt(() => (own ? call("exercise.update", { id: e.id, patch: { laterality } }) : call("exercise.fork", { id: e.id, patch: { laterality } })), "Couldn't save the sides."));
  };
  const archive = () => confirmDestructive({
    title: "Archive this exercise?", message: "It leaves your library and pickers. Past workouts keep it.", action: "Archive exercise",
    onConfirm: () => { setMenu(false); if (attempt(() => { call("exercise.delete", { id: e.id }); return true; }, "Couldn't archive it.")) { toast("Archived"); router.back(); } },
  });
  return (
    <Page fallback="/plan" testID="screen-exercise-detail" title={e.name} right={<>
      <IconButton testID="exercise-favorite" icon={d.prefs.favorite ? StarOn : Star} label={d.prefs.favorite ? "Remove favorite" : "Add favorite"} onPress={() => attempt(() => call("exercise.setFavorite", { exerciseId: e.id, favorite: !d.prefs.favorite }))} />
      <IconButton testID="exercise-more" icon={DotsThree} label={`More options for ${e.name}`} onPress={() => setMenu(true)} />
    </>}>
      <View>
        <Text variant="label">{[e.muscleTargets?.filter((m) => m.role === "primary").map((m) => muscleLabel(m.muscle)).join(", "), e.equipment ? equipLabel(e.equipment) : null, e.isCustom ? (own ? "Custom, private" : "Custom") : null].filter(Boolean).join(" · ")}</Text>
        {e.muscleTargets?.some((m) => m.role === "secondary") ? <Text variant="label" tone="secondary" weight="regular">Also works {e.muscleTargets.filter((m) => m.role === "secondary").map((m) => muscleLabel(m.muscle).toLowerCase()).join(", ")}</Text> : null}
        {e.exerciseType !== "weight_reps" ? <Text variant="label" tone="secondary" weight="regular">Logged as {typeLabel(e.exerciseType).toLowerCase()}</Text> : null}
      </View>
      <Segmented value={tab} onChange={setTab} options={[{ value: "summary", label: "Summary" }, { value: "history", label: "History" }, { value: "howto", label: "How to" }]} />
      {tab === "summary" ? <>
        {d.machine ? (
          <Block><Text variant="label" tone="secondary">Machine</Text><Text variant="bodyStrong">{[d.machine.brand, d.machine.name].filter(Boolean).join(" · ")}</Text>
            {d.machine.settings?.length ? <Text tone="secondary">{d.machine.settings.map((s) => `${s.label}${s.value != null ? ` ${s.value}` : ""}`).join(" · ")}</Text> : null}
            {d.machine.notes ? <Text tone="secondary">{d.machine.notes}</Text> : null}</Block>
        ) : null}
        {mediaUrl ? <Image testID="exercise-media" source={{ uri: mediaUrl }} accessibilityLabel={`${e.name} demo`} style={{ width: "100%", aspectRatio: 16 / 9, borderRadius: 12 }} contentFit="cover" /> : null}
        {charted ? <Button testID="exercise-metric" label={METRICS.find(([k]) => k === metric)![1]} accessibilityLabel={`Chart shows ${METRICS.find(([k]) => k === metric)![1]}. Change`} kind="ghost" icon={<CaretDown size={18} color={c.text} />} onPress={() => setMetricMenu(true)} /> : null}
        {series.length === 0 ? (d.history.length && !charted ? null : <Text testID="summary-empty" tone="secondary">{charted ? "Nothing to chart here yet. Choose another chart above." : "No sets logged yet. Your chart and records show up here."}</Text>) : (
          <LineChart testID="exercise-chart" label={metric} points={series} format={(v) => (metric === "reps" ? `${Math.round(v)}` : `${Math.round(v * 10) / 10} ${u}`)} />
        )}
        {verdict?.scorePct != null ? <NavGroup><MenuRow testID="confidence-open" label="How sure is this?" value={`${verdict.scorePct}%`} onPress={() => setSure(true)} /></NavGroup> : null}
        {d.records.length ? (
          <NavGroup title="Records">
            {d.records.map((r, i) => {
              const sessionId = workoutAt(r.at);
              const value = bigNumbers(plainWords(r.value));
              return sessionId
                ? <NavItem key={`${r.label} ${r.at}`} testID={`record-${i}`} title={plainWords(r.label)} value={value} onPress={() => router.push({ pathname: "/history/[id]", params: { id: sessionId } })} />
                : (
                  <View key={`${r.label} ${r.at}`} testID={`record-${i}`} style={{ flexDirection: "row", gap: 12, minHeight: 56, alignItems: "center", paddingHorizontal: 16 }}>
                    <Text style={{ flex: 1 }}>{plainWords(r.label)}</Text><Text variant="bodyStrong" style={{ flexShrink: 1, textAlign: "right" }}>{value}</Text>
                  </View>
                );
            })}
          </NavGroup>
        ) : null}
        {d.history.some((h) => h.sets.some((s) => s.reps != null && s.weightKg != null)) ? (
          <NavGroup><MenuRow testID="exercise-rep-bests" label="Best weight for each rep count" value={setRecs ? "Hide" : "Show"} icon={setRecs ? CaretUp : CaretDown} onPress={() => setSetRecs(!setRecs)} /></NavGroup>
        ) : null}
        {setRecs ? Object.entries(d.history.flatMap((h) => h.sets).reduce<Record<number, number>>((acc, s) => { if (s.reps != null && s.weightKg != null && s.weightKg > (acc[s.reps] ?? 0)) acc[s.reps] = s.weightKg; return acc; }, {})).sort((a, b) => Number(a[0]) - Number(b[0])).map(([reps, kg]) => (
          <View key={reps} style={{ flexDirection: "row", justifyContent: "space-between", minHeight: 40, alignItems: "center" }}>
            <Text>{reps} rep{reps === "1" ? "" : "s"}</Text><Text variant="bodyStrong">{fmtWeight(kg, u)}</Text>
          </View>
        )) : null}
      </> : null}
      {tab === "history" ? (d.history.length === 0 ? <Text testID="history-empty" tone="secondary">No workouts with this exercise yet.</Text> : d.history.map((h) => (
        <Pressable key={h.sessionId} testID={`history-session-${h.sessionId}`} accessibilityRole="button" accessibilityHint="Opens this workout" onPress={() => router.push({ pathname: "/history/[id]", params: { id: h.sessionId } })}>
          <Block>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Text variant="bodyStrong" style={{ flex: 1 }}>{new Date(h.startedAt).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}</Text>
              <CaretRight size={18} color={c.text2} />
            </View>
            {h.sets.map((s) => <Text key={s.id} tone="secondary" style={{ fontVariant: ["tabular-nums"] }}>{setName(h.sets, s)} {s.weightKg != null ? fmtWeight(s.weightKg, u) : ""}{s.reps != null ? ` × ${s.reps}` : ""}{s.rir != null ? ` · RIR ${s.rir}` : ""}</Text>)}
          </Block>
        </Pressable>
      ))) : null}
      {tab === "howto" ? (e.instructions?.length ? e.instructions.map((s, i) => <View key={i} style={{ flexDirection: "row", gap: 12 }}><Text variant="bodyStrong" tone="accent" style={{ width: 24 }}>{i + 1}</Text><Text style={{ flex: 1 }}>{s}</Text></View>) : <Text testID="howto-empty" tone="secondary">No instructions for this exercise yet.</Text>) : null}
      {e.notes ? <Block><Text variant="label" tone="secondary">Notes</Text><Text>{e.notes}</Text></Block> : null}

      <Sheet scroll visible={sure} onClose={() => setSure(false)} title="How sure is this?">
        {verdict ? (
          <View testID="evidence-sheet" style={{ gap: 12 }}>
            <Text>{verdict.word}: {verdict.scorePct}% confident{verdict.scoreLevel === "low" ? ", so take it as a first guess" : ""}.</Text>
            {verdict.scoreBasis ? <Text tone="secondary">{plainWords(verdict.scoreBasis)}</Text> : null}
            {verdict.scoreRaise ? <><Text variant="label" tone="secondary" weight="semibold">What would raise it</Text><Text>{plainWords(verdict.scoreRaise)}</Text></> : null}
            {verdict.scoreFormula ? <Text variant="caption" tone="secondary">{verdict.scoreFormula}</Text> : null}
            <Text variant="caption" tone="secondary">The percentage is a statistic on your own data, not a promise.</Text>
          </View>
        ) : null}
      </Sheet>
      <Sheet scroll visible={menu} onClose={() => setMenu(false)} title="Exercise">
        {own ? <MenuRow testID="exercise-edit" label="Edit" onPress={() => { setMenu(false); router.push({ pathname: "/exercises/edit", params: { id: e.id } }); }} /> : null}
        {own ? <MenuRow testID="exercise-machine" label={d.machine ? "Change machine" : "Attach machine"} onPress={() => { setMenu(false); setMachine(true); }} /> : null}
        <MenuRow testID="exercise-duplicate" label="Make my own copy" onPress={copyIt} />
        <Text variant="label" tone="secondary" weight="semibold">Sides</Text>
        <Segmented prefix="exercise-sides" value={e.laterality === "unilateral" ? "unilateral" : "bilateral"} onChange={setSides} options={[{ value: "bilateral", label: "Both together" }, { value: "unilateral", label: "One side at a time" }]} />
        <Text variant="label" tone="secondary" weight="semibold">Weight unit</Text>
        <Segmented prefix="exercise-unit" value={d.prefs.weightUnit ?? "default"} onChange={(v) => attempt(() => call("exercise.setUnit", { exerciseId: e.id, unit: v === "default" ? null : v }))} options={[{ value: "default", label: "Default" }, { value: "kg", label: "kg" }, { value: "lb", label: "lb" }]} />
        <Switch2 testID="exercise-excluded" label="Keep out of programs" value={d.prefs.generatorExcluded} onChange={(v) => attempt(() => call("exercise.setExcluded", { exerciseId: e.id, excluded: v }))} />
        {own ? <MenuRow testID="exercise-archive" label="Archive exercise" danger onPress={archive} /> : null}
      </Sheet>
      <Sheet visible={metricMenu} onClose={() => setMetricMenu(false)} title="Chart shows">
        {METRICS.map(([k, l]) => <MenuRow key={k} testID={`exercise-metric-${k}`} label={l} selected={metric === k} onPress={() => { setMetric(k); setMetricMenu(false); }} />)}
      </Sheet>
      <MachineAttachSheet visible={machine} title={`Attach a machine · ${e.name}`} currentId={e.machineId} onClose={() => setMachine(false)}
        onAttach={(m) => { setMachine(false); attempt(() => call("exercise.update", { id: e.id, patch: { machineId: m?.id ?? null } })); }} />
    </Page>
  );
}
