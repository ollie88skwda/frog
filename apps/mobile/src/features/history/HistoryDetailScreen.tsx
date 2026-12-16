import { useRouter } from "expo-router";
import { Camera, CalendarBlank, Copy, ListPlus, Minus, Plus, ShareNetwork, Trash, X } from "phosphor-react-native";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useCall, useEngine, useEngineInstance, type EngineError, type HistoryDetailView, type Id, type NewRoutineInput } from "../../engine";
import { radius, useTheme } from "../../theme";
import { Button, Card, Dialog, EmptyState, IconButton, Sheet, Text, TextField, useToast } from "../../ui";
import { displayWeight, fmtDate, fmtDuration, fmtTime, fmtVolume, setLine, unitLabel } from "./format";
import { useMediaUrl } from "../media/useMediaUrl";
import { openSession } from "./nav";
import { Page } from "./Page";
import { PostSaveSummary } from "./PostSaveSummary";
import { SharePanel } from "./SharePanel";

const MAX_PHOTOS = 3;
const errText = (e: unknown) => (e as EngineError | undefined)?.message ?? "Something went wrong. Try again.";

export function HistoryDetailScreen({ id, summary }: { id: Id; summary: boolean }) {
  const { c } = useTheme();
  const router = useRouter();
  const call = useCall();
  const toast = useToast();
  const { data: d } = useEngine("history.detail", { sessionId: id });
  const [showSummary, setShowSummary] = useState(summary);
  const [confirm, setConfirm] = useState(false);
  const [saveRoutine, setSaveRoutine] = useState(false);
  const [routineName, setRoutineName] = useState("");
  const [share, setShare] = useState(false);
  const [dateSheet, setDateSheet] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!d) {
    return (
      <Page id="screen-history-detail" title="Session" back>
        <EmptyState title="Session not found." body="It may have been deleted." action="Back to history" onAction={() => router.replace("/history")} />
      </Page>
    );
  }
  const u = d.units.weight;
  const s = d.session;
  const noBlocks = d.blocks.length === 0;

  function doDelete() {
    try { call("session.delete", { sessionId: id }); router.replace("/history"); toast("Session deleted"); }
    catch (e) { setError(errText(e)); }
  }
  function doSaveRoutine() {
    const input: NewRoutineInput = {
      name: routineName.trim() || s.title || "New routine",
      exercises: d!.blocks.map((b, i) => ({
        exerciseId: b.exercise.id, orderIndex: i, supersetGroup: b.supersetGroup, restSec: null, note: b.note,
        sets: groupSets(b.sets).map((x, si) => ({ setNo: si, setType: x.setType, targetWeightKg: x.weightKg, targetReps: x.reps, targetRepsMax: null, targetDurationSec: x.durationSec, targetDistanceM: x.distanceM })),
      })),
    };
    try { call("routine.create", { input }); setSaveRoutine(false); toast("Routine created"); router.push("/plan"); }
    catch (e) { setError(errText(e)); }
  }
  function copyWorkout() {
    if (busy) return;
    setBusy(true); setError(null);
    try {
      const n = call("session.start", { title: s.title });
      for (const b of d!.blocks) call("session.addExercise", { sessionId: n.id, exerciseId: b.exercise.id });
      openSession(router, n.id);
    } catch (e) { setError(errText(e)); }
    setBusy(false);
  }

  const conds = d.conditions.filter((x) => x.value != null && x.value !== "");
  return (
    <Page id="screen-history-detail" title={s.title ?? "Session"} subtitle={`${fmtDate(s.startedAt)} · ${fmtTime(s.startedAt)}`} back
      right={<IconButton testID="history-share-btn" icon={ShareNetwork} label="Share as image" tone="filled" onPress={() => setShare(true)} />}>
      {error ? <Text tone="danger" accessibilityRole="alert">{error}</Text> : null}

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
        <Button testID="save-as-routine-btn" label="Save as routine" kind="ghost" disabled={noBlocks} icon={<ListPlus size={20} color={c.text} />} onPress={() => { setRoutineName(s.title ?? ""); setSaveRoutine(true); }} />
        <Button testID="copy-workout-btn" label={busy ? "Copying…" : "Copy workout"} kind="ghost" disabled={noBlocks || busy} icon={<Copy size={20} color={c.text} />} onPress={copyWorkout} />
        <Button testID="history-delete" label="Delete" kind="danger" icon={<Trash size={20} color={c.onDanger} />} onPress={() => setConfirm(true)} />
      </View>

      <Pressable testID="session-date-input" accessibilityRole="button" accessibilityLabel={`Session start ${fmtDate(s.startedAt)} ${fmtTime(s.startedAt)}. Edit to backdate`} onPress={() => setDateSheet(true)}
        style={{ minHeight: 48, flexDirection: "row", alignItems: "center", gap: 8 }}>
        <CalendarBlank size={20} color={c.text2} />
        <Text tone="secondary">Edit start time</Text>
      </Pressable>

      <View testID="history-totals" accessible accessibilityLabel={`${fmtDuration(d.totals.durationMs)}, ${d.totals.setCount} sets, ${fmtVolume(d.totals.volumeKg, u)}, ${d.totals.prCount} records`} style={{ flexDirection: "row", gap: 8 }}>
        {[["Time", fmtDuration(d.totals.durationMs)], ["Sets", String(d.totals.setCount)], ["Volume", fmtVolume(d.totals.volumeKg, u)]].map(([l, v]) => (
          <View key={l} style={{ flex: 1, padding: 12, borderRadius: radius.md, backgroundColor: c.subtle, gap: 2 }}>
            <Text variant="label" tone="secondary">{l}</Text>
            <Text variant="bodyStrong" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ fontVariant: ["tabular-nums"] }}>{v}</Text>
          </View>
        ))}
      </View>

      {conds.length > 0 ? <Text testID="history-conditions" tone="secondary" style={{ fontVariant: ["tabular-nums"] }}>{conds.map((x) => `${x.name}: ${String(x.value)}${x.unit ? ` ${x.unit}` : ""}`).join(" · ")}</Text> : null}
      {s.notes ? <Card><Text variant="label" tone="secondary">NOTES</Text><Text>{s.notes}</Text></Card> : null}

      <Photos d={d} />

      {d.vsPlan && d.vsPlan.length > 0 ? (
        <Card>
          <Text variant="heading">vs plan</Text>
          {d.vsPlan.map((r) => (
            <Text key={r.exerciseName} variant="label" tone="secondary" style={{ fontVariant: ["tabular-nums"], minHeight: 28 }}>
              {r.exerciseName}: {r.doneSets}{r.plannedSets != null ? ` of ${r.plannedSets}` : ""} sets{r.topLoadKg != null ? ` · top ${displayWeight(r.topLoadKg, u)} ${unitLabel(u)}` : ""}
            </Text>
          ))}
        </Card>
      ) : null}

      <View style={{ gap: 12 }}>
        {d.blocks.map((b) => (
          <Card key={b.id} padded={false}>
            <View style={{ padding: 16, paddingBottom: 8, flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <Text variant="heading" numberOfLines={1} style={{ flex: 1 }}>{b.exercise.name}</Text>
              <Text variant="label" tone="secondary">{groupSets(b.sets).length} {groupSets(b.sets).length === 1 ? "set" : "sets"}</Text>
            </View>
            {b.prs.length > 0 ? <Text variant="label" tone="accent" style={{ paddingHorizontal: 16 }}>{b.prs.map((p) => p.label).join(" · ")}</Text> : null}
            {b.sets.length === 0 ? <Text tone="secondary" style={{ padding: 16 }}>No sets logged.</Text> : b.sets.map((set) => { const n = [...new Set(b.sets.map((x) => x.setNo))].sort((a, z) => a - z).indexOf(set.setNo) + 1; return (
              <View key={set.id} accessible accessibilityLabel={`Set ${n}${set.side ? ` ${set.side}` : ""}, ${setLine(set, u)}${set.rir != null ? `, RIR ${set.rir}` : ""}`}
                style={{ minHeight: 48, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16 }}>
                <Text tone="secondary" style={{ width: 40, fontVariant: ["tabular-nums"] }}>{set.setType === "warmup" ? "W" : n}{set.side ? ` ${set.side === "left" ? "L" : "R"}` : ""}</Text>
                <Text variant="bodyStrong" style={{ flex: 1, fontVariant: ["tabular-nums"] }}>{setLine(set, u)}</Text>
                <Text tone="secondary" style={{ fontVariant: ["tabular-nums"] }}>{set.rir != null ? `RIR ${set.rir}` : ""}</Text>
              </View>
            ); })}
            {b.note ? <Text variant="label" tone="secondary" style={{ padding: 16 }}>{b.note}</Text> : null}
            <View style={{ height: 8 }} />
          </Card>
        ))}
      </View>

      <Dialog visible={confirm} onClose={() => setConfirm(false)} title="Delete this session?" body="The session and its sets disappear from history and findings. Nothing is destroyed on the server." confirm="Delete session" danger onConfirm={doDelete} />

      <Sheet visible={saveRoutine} onClose={() => setSaveRoutine(false)} title="Save as routine">
        <Text tone="secondary">This workout's logged sets become the routine's targets. You can tweak it later in the builder.</Text>
        <TextField testID="routine-name-input" label="Routine name" value={routineName} onChangeText={setRoutineName} placeholder="Routine name" autoFocus />
        <Button testID="save-as-routine-confirm" full label="Create routine" icon={<ListPlus size={20} color={c.onAction} />} disabled={noBlocks} onPress={doSaveRoutine} />
      </Sheet>

      <Sheet visible={share} onClose={() => setShare(false)} title="Share as image">
        <ScrollView style={{ maxHeight: 640 }}><SharePanel sessionId={id} filename={`workout-${id.slice(0, 8)}`} testID="share-export" /></ScrollView>
      </Sheet>

      <DateSheet visible={dateSheet} onClose={() => setDateSheet(false)} startedAt={s.startedAt} onSave={(ms) => { try { call("session.update", { sessionId: id, patch: { startedAt: ms } }); setDateSheet(false); } catch (e) { setError(errText(e)); setDateSheet(false); } }} />
      {showSummary ? <PostSaveSummary sessionId={id} onDismiss={() => { setShowSummary(false); router.setParams({ summary: undefined }); }} /> : null}
    </Page>
  );
}

/** One row per physical set: a unilateral pair (two rows, one setNo) counts once, the left row is the template. */
function groupSets(sets: HistoryDetailView["blocks"][number]["sets"]) {
  const seen = new Set<number>();
  return sets.filter((s) => (seen.has(s.setNo) ? false : (seen.add(s.setNo), true)));
}

function DateSheet({ visible, onClose, startedAt, onSave }: { visible: boolean; onClose: () => void; startedAt: number; onSave: (ms: number) => void }) {
  const [ms, setMs] = useState(startedAt);
  const step = (label: string, delta: number) => (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 52 }}>
      <Text>{label}</Text>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <IconButton testID={`date-${label.toLowerCase()}-less`} icon={Minus} label={`Earlier ${label}`} onPress={() => setMs((v) => v - delta)} />
        <Text variant="bodyStrong" style={{ minWidth: 132, textAlign: "center", fontVariant: ["tabular-nums"] }}>{label === "Day" ? fmtDate(ms) : fmtTime(ms)}</Text>
        <IconButton testID={`date-${label.toLowerCase()}-more`} icon={Plus} label={`Later ${label}`} onPress={() => setMs((v) => v + delta)} />
      </View>
    </View>
  );
  return (
    <Sheet visible={visible} onClose={onClose} title="Session start">
      {step("Day", 86_400_000)}
      {step("Time", 15 * 60_000)}
      <Button testID="date-save" full label="Save" onPress={() => onSave(ms)} />
    </Sheet>
  );
}

/** Session photos: up to 3, thumbnails with delete; add from the library. */
function Photos({ d }: { d: HistoryDetailView }) {
  const { c } = useTheme();
  const call = useCall();
  const eng = useEngineInstance();
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function add() {
    setErr(null);
    try {
      const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsMultipleSelection: true, selectionLimit: MAX_PHOTOS - d.media.length, quality: 0.8 });
      if (r.canceled) return;
      setBusy(true);
      let pos = d.media.length;
      for (const a of r.assets.slice(0, MAX_PHOTOS - d.media.length)) await eng.callAsync("media.putSessionPhoto", { sessionId: d.session.id, fileUri: a.uri, position: pos++ });
    } catch (e) { setErr(errText(e)); }
    setBusy(false);
  }
  if (d.media.length === 0 && d.session.endedAt == null) return null;
  return (
    <View style={{ gap: 8 }}>
      <View testID="history-photos" style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        {d.media.map((m, i) => {
          return (
            <View key={m.id} style={{ width: 104, height: 104, borderRadius: radius.md, backgroundColor: c.hover, overflow: "hidden" }}>
              <PhotoImg path={m.path} i={i} />
              <Pressable testID={`photo-delete-${i}`} accessibilityRole="button" accessibilityLabel={`Delete photo ${i + 1}`} onPress={() => call("media.deleteSession", { id: m.id })}
                style={{ position: "absolute", top: 0, right: 0, width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
                <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: c.bg, alignItems: "center", justifyContent: "center" }}><X size={16} color={c.text} /></View>
              </Pressable>
            </View>
          );
        })}
        {d.media.length < MAX_PHOTOS ? (
          <Pressable testID="photo-add" accessibilityRole="button" accessibilityLabel="Add photo" disabled={busy} onPress={() => void add()}
            style={{ width: 104, height: 104, borderRadius: radius.md, backgroundColor: c.subtle, alignItems: "center", justifyContent: "center", gap: 4, opacity: busy ? 0.5 : 1 }}>
            <Camera size={28} color={c.accentText} /><Text variant="label" tone="accent">Add photo</Text>
          </Pressable>
        ) : null}
      </View>
      {err ? <Text variant="label" tone="danger">{err}</Text> : null}
    </View>
  );
}

function PhotoImg({ path, i }: { path: string; i: number }) {
  const { c } = useTheme();
  const uri = useMediaUrl(path);
  return uri ? <Image source={{ uri }} style={{ width: 104, height: 104 }} accessibilityLabel={`Workout photo ${i + 1}`} /> : <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}><Camera size={28} color={c.text2} /></View>;
}
