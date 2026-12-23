"use no memo";
import { repsLeft } from "../session/model";
import { plainWords } from "../words";
import { useRouter } from "expo-router";
import { DotsThree, Star } from "phosphor-react-native";
import { useMemo, useState } from "react";
import { Image } from "expo-image";
import { View } from "react-native";
import { useCall, useEngine, type ExerciseDetailView } from "../../engine";
import { LineChart } from "../charts/LineChart";
import { Chip, Dialog, EmptyState, IconButton, Segmented, Sheet, Text, useToast } from "../../ui";
import { displayWeight, setName } from "../history/format";
import { fmtWeight, useWeightUnit } from "../plan/format";
import { Page } from "../plan/Page";
import { Block, MenuRow, Switch2, useAttempt } from "../plan/parts";
import { MachineAttachSheet } from "../machines/MachineAttach";
import { equipLabel, muscleLabel, typeLabel } from "./taxonomy";

type Tab = "summary" | "history" | "howto";
type Metric = "e1rm" | "volume" | "weight" | "reps";

export function ExerciseDetailScreen({ id }: { id: string }) {
  const router = useRouter();
  const call = useCall();
  const toast = useToast();
  const attempt = useAttempt();
  const u = useWeightUnit();
  const d = useEngine("exercise.detail", { id }).data;
  const [tab, setTab] = useState<Tab>("summary");
  const [menu, setMenu] = useState(false);
  const [del, setDel] = useState(false);
  const [machine, setMachine] = useState(false);
  const [metric, setMetric] = useState<Metric>("e1rm");
  const [setRecs, setSetRecs] = useState(false);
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
  if (!d) return <Page testID="screen-exercise-detail" title="Exercise"><EmptyState title="Exercise not found" body="It may have been archived." /></Page>;
  const e = d.exercise;
  const own = e.isCustom && e.ownerId !== null;
  const dup = () => {
    setMenu(false);
    const copy = attempt(() => call("exercise.fork", { id: e.id, patch: { name: `${e.name} (copy)` } }), "Couldn't duplicate.");
    if (copy) router.replace(`/exercises/${copy.id}`);
  };
  return (
    <Page testID="screen-exercise-detail" title={e.name} right={<>
      <IconButton testID="exercise-favorite" icon={Star} label={d.prefs.favorite ? "Remove favorite" : "Add favorite"} onPress={() => attempt(() => call("exercise.setFavorite", { exerciseId: e.id, favorite: !d.prefs.favorite }))} />
      <IconButton testID="exercise-more" icon={DotsThree} label="More" onPress={() => setMenu(true)} />
    </>}>
      <View>
        <Text variant="label">{[e.muscleTargets?.filter((m) => m.role === "primary").map((m) => muscleLabel(m.muscle)).join(", "), e.equipment ? equipLabel(e.equipment) : null, e.isCustom ? (own ? "Custom, private" : "Custom") : null].filter(Boolean).join(" · ")}</Text>
        {e.muscleTargets?.some((m) => m.role === "secondary") ? <Text variant="label" tone="secondary" weight="regular">Also works {e.muscleTargets.filter((m) => m.role === "secondary").map((m) => muscleLabel(m.muscle).toLowerCase()).join(", ")}</Text> : null}
        {e.exerciseType !== "weight_reps" ? <Text variant="label" tone="secondary" weight="regular">Logged as {typeLabel(e.exerciseType).toLowerCase()}</Text> : null}
      </View>
      <Segmented value={tab} onChange={setTab} options={[{ value: "summary", label: "Summary" }, { value: "history", label: "History" }, { value: "howto", label: "How to" }]} />
      {tab === "summary" ? <>
        {d.machine ? (
          <Block><Text variant="caption" tone="secondary">MACHINE</Text><Text variant="bodyStrong">{[d.machine.brand, d.machine.name].filter(Boolean).join(" · ")}</Text>
            {d.machine.settings?.length ? <Text tone="secondary">{d.machine.settings.map((s) => `${s.label}${s.value != null ? ` ${s.value}` : ""}`).join(" · ")}</Text> : null}
            {d.machine.notes ? <Text tone="secondary">{d.machine.notes}</Text> : null}</Block>
        ) : null}
        {mediaUrl ? <Image testID="exercise-media" source={{ uri: mediaUrl }} accessibilityLabel={`${e.name} demo`} style={{ width: "100%", aspectRatio: 16 / 9, borderRadius: 12 }} contentFit="cover" /> : null}
        {series.length === 0 ? <Text testID="summary-empty" tone="secondary">No sets logged yet. Your chart and records show up here.</Text> : (
          <LineChart testID="exercise-chart" label={metric} points={series} format={(v) => (metric === "reps" ? `${Math.round(v)}` : `${Math.round(v * 10) / 10} ${u}`)} />
        )}
        {d.history.length ? (
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
            {([["e1rm", "Estimated max"], ["volume", "Volume"], ["weight", "Top weight"], ["reps", "Top reps"]] as const).map(([k, l]) => <View key={k} testID={`exercise-metric-${k}`}><Chip label={l} selected={metric === k} onPress={() => setMetric(k)} /></View>)}
          </View>
        ) : null}
        {d.records.length ? <Text variant="heading" style={{ marginTop: 8 }}>Records</Text> : null}
        {d.records.map((r) => (
          <View key={r.label} style={{ flexDirection: "row", justifyContent: "space-between", minHeight: 44, alignItems: "center" }}>
            <Text style={{ flex: 1 }}>{plainWords(r.label)}</Text><Text variant="bodyStrong">{plainWords(r.value)}</Text>
          </View>
        ))}
        {d.history.length ? <Chip label="Best weight for each rep count" selected={setRecs} onPress={() => setSetRecs(!setRecs)} /> : null}
        {setRecs ? Object.entries(d.history.flatMap((h) => h.sets).reduce<Record<number, number>>((acc, s) => { if (s.reps != null && s.weightKg != null && s.weightKg > (acc[s.reps] ?? 0)) acc[s.reps] = s.weightKg; return acc; }, {})).sort((a, b) => Number(a[0]) - Number(b[0])).map(([reps, kg]) => (
          <View key={reps} style={{ flexDirection: "row", justifyContent: "space-between", minHeight: 40, alignItems: "center" }}>
            <Text>{reps} rep{reps === "1" ? "" : "s"}</Text><Text variant="bodyStrong">{fmtWeight(kg, u)}</Text>
          </View>
        )) : null}
      </> : null}
      {tab === "history" ? (d.history.length === 0 ? <Text testID="history-empty" tone="secondary">No workouts with this exercise yet.</Text> : d.history.map((h) => (
        <Block key={h.sessionId}>
          <View testID={`history-session-${h.sessionId}`} style={{ gap: 4 }}>
            <Text variant="bodyStrong">{new Date(h.startedAt).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}</Text>
            {h.sets.map((s) => <Text key={s.id} tone="secondary" style={{ fontVariant: ["tabular-nums"] }}>{setName(h.sets, s)} {s.weightKg != null ? fmtWeight(s.weightKg, u) : ""}{s.reps != null ? ` × ${s.reps}` : ""}{s.rir != null ? ` · ${repsLeft(s.rir)}` : ""}</Text>)}
          </View>
        </Block>
      ))) : null}
      {tab === "howto" ? (e.instructions?.length ? e.instructions.map((s, i) => <View key={i} style={{ flexDirection: "row", gap: 12 }}><Text variant="bodyStrong" tone="accent" style={{ width: 24 }}>{i + 1}</Text><Text style={{ flex: 1 }}>{s}</Text></View>) : <Text testID="howto-empty" tone="secondary">No instructions for this exercise yet.</Text>) : null}
      {e.notes ? <Block><Text variant="caption" tone="secondary">NOTES</Text><Text>{e.notes}</Text></Block> : null}

      <Sheet visible={menu} onClose={() => setMenu(false)} title="Exercise">
        {own ? <MenuRow testID="exercise-edit" label="Edit" onPress={() => { setMenu(false); router.push({ pathname: "/exercises/edit", params: { id: e.id } }); }} /> : null}
        {own ? <MenuRow testID="exercise-machine" label={d.machine ? "Change machine" : "Attach machine"} onPress={() => { setMenu(false); setMachine(true); }} /> : null}
        <MenuRow testID="exercise-duplicate" label={e.isCustom && e.ownerId === null ? "Make a private copy" : e.isCustom ? "Duplicate exercise" : "Customise this exercise"} onPress={dup} />
        <Switch2 testID="exercise-excluded" label="Keep out of generated programs" value={d.prefs.generatorExcluded} onChange={(v) => attempt(() => call("exercise.setExcluded", { exerciseId: e.id, excluded: v }))} />
        <MenuRow label={`Weight unit: ${d.prefs.weightUnit ?? "default"}`} sub="Tap to cycle default, kg, lb" onPress={() => attempt(() => call("exercise.setUnit", { exerciseId: e.id, unit: d.prefs.weightUnit == null ? "kg" : d.prefs.weightUnit === "kg" ? "lb" : null }))} />
        {own && !d.hasLoggedSets ? <MenuRow testID="exercise-archive" label="Archive" danger onPress={() => { setMenu(false); setTimeout(() => setDel(true), 350); }} /> : null}
        {own && d.hasLoggedSets ? <MenuRow testID="exercise-archive" label="Archive" danger onPress={() => { setMenu(false); setTimeout(() => setDel(true), 350); }} /> : null}
      </Sheet>
      <Dialog visible={del} onClose={() => setDel(false)} title="Archive this exercise?" body="It leaves your library and pickers. Past workouts keep it." confirm="Archive" danger
        onConfirm={() => { if (attempt(() => call("exercise.delete", { id: e.id }))) { toast("Archived"); router.back(); } }} />
      <MachineAttachSheet visible={machine} title={`Attach a machine · ${e.name}`} currentId={e.machineId} onClose={() => setMachine(false)}
        onAttach={(m) => { setMachine(false); attempt(() => call("exercise.update", { id: e.id, patch: { machineId: m?.id ?? null } })); }} />
    </Page>
  );
}
