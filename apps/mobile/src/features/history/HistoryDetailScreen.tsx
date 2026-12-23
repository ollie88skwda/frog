import { InfoTip } from "../lessons/InfoTip";
import { useRouter } from "expo-router";
import { ArrowLeft, ArrowRight, Camera, CalendarBlank, Copy, DotsThree, ListPlus, Minus, PencilSimple, Plus, ShareNetwork, Trash, X } from "phosphor-react-native";
import { randomUUID } from "expo-crypto";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useCall, useEngine, useEngineInstance, type EngineError, type HistoryDetailView, type Id, type NewRoutineInput } from "../../engine";
import { radius, useTheme } from "../../theme";
import { Button, Card, Dialog, EmptyState, IconButton, Sheet, Text, TextField, useToast, ListName } from "../../ui";
import { ExercisePicker } from "../library/Picker";
import { displayWeight, fmtDate, fmtDuration, fmtTime, fmtVolume, setLine, unitLabel } from "./format";
import { useMediaUrl } from "../media/useMediaUrl";
import { openSession } from "./nav";
import { repsLeft } from "../session/model";
import { plainWords } from "../words";
import { Page } from "./Page";
import { PostSaveSummary } from "./PostSaveSummary";
import { SharePanel } from "./SharePanel";

const MAX_PHOTOS = 3;
const errText = (e: unknown) => (e as EngineError | undefined)?.message ?? "Something went wrong. Try again.";

/** Working sets only: warm-ups are listed but never counted. */
const workCount = (sets: HistoryDetailView["blocks"][number]["sets"]) => groupSets(sets).filter((g) => g.setType !== "warmup").length;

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
  const [menu, setMenu] = useState(false);
  const [edit, setEdit] = useState(false);
  const [setSheet, setSetSheet] = useState<{ set: HistoryDetailView["blocks"][number]["sets"][number]; n: number } | null>(null);
  const [picker, setPicker] = useState(false);
  const [rmBlock, setRmBlock] = useState<string | null>(null);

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
        exerciseId: b.exercise.id, orderIndex: i, supersetGroup: b.supersetGroup, restSec: b.restSec ?? null, note: b.note,
        sets: groupSets(b.sets).map((x, si) => ({ setNo: si, setType: x.setType, targetWeightKg: x.weightKg, targetReps: x.reps, targetRepsMax: null, targetDurationSec: x.durationSec, targetDistanceM: x.distanceM, targetRirMin: x.rir ?? x.rirMin ?? null, targetRirMax: x.rir ?? x.rirMax ?? null, laterality: b.exercise.laterality })),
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
      for (const b of d!.blocks) {
        const bid = call("session.addExercise", { sessionId: n.id, exerciseId: b.exercise.id });
        // seed: carry the source block's rest, superset, note and its working-set targets so the new session prefills the same values
        const work = groupSets(b.sets).filter((x) => x.setType !== "warmup");
        const top = work.reduce<number | null>((m, x) => (x.weightKg != null && (m == null || x.weightKg > m) ? x.weightKg : m), null);
        const reps = work.map((x) => x.reps).filter((x): x is number => x != null);
        call("session.updateBlock", { sessionExerciseId: bid, patch: { supersetGroup: b.supersetGroup, restSec: b.restSec ?? null, note: b.note, plannedSets: work.length || null, plannedLoadKg: top, plannedRepsMin: reps.length ? Math.min(...reps) : null, plannedRepsMax: reps.length ? Math.max(...reps) : null } });
      }
      openSession(router, n.id);
    } catch (e) { setError(errText(e)); }
    setBusy(false);
  }

  function addSet(b: HistoryDetailView["blocks"][number]) {
    const g = groupSets(b.sets);
    const last = g[g.length - 1];
    const setNo = (b.sets.reduce((m, x) => Math.max(m, x.setNo), -1)) + 1;
    try {
      call("set.log", { sessionExerciseId: b.id, id: randomUUID(), setNo, set: { weightKg: last?.weightKg ?? null, reps: last?.reps ?? null, rir: last?.rir ?? null, durationSec: last?.durationSec ?? null, distanceM: last?.distanceM ?? null } });
    } catch (e) { setError(errText(e)); }
  }

  function deleteSet(setId: Id, n: number) {
    setSetSheet(null);
    try {
      call("set.delete", { setId });
      toast(n > 0 ? `Set ${n} deleted` : "Warm-up deleted", () => { try { call("set.restore", { setId }); } catch (e) { setError(errText(e)); } });
    } catch (e) { setError(errText(e)); }
  }

  const conds = d.conditions.filter((x) => x.value != null && x.value !== "");
  return (
    <Page id="screen-history-detail" title={s.title ?? "Session"} subtitle={`${fmtDate(s.startedAt)} · ${fmtTime(s.startedAt)}`} back
      right={edit ? <Button testID="history-edit-done" label="Done" kind="fern" onPress={() => setEdit(false)} />
        : <IconButton testID="history-menu-btn" icon={DotsThree} label="More actions" tone="filled" onPress={() => setMenu(true)} />}>
      {error ? <Text tone="danger" accessibilityRole="alert">{error}</Text> : null}

      {edit ? (
        <View style={{ gap: 8 }}>
          <TextField testID="edit-title" label="Title" defaultValue={s.title ?? ""} placeholder="Workout" onEndEditing={(e) => { const v = e.nativeEvent.text.trim(); if (v !== (s.title ?? "")) call("session.update", { sessionId: id, patch: { title: v || null } }); }} />
          <TextField testID="edit-notes" label="Notes" defaultValue={s.notes ?? ""} placeholder="How it went" multiline onEndEditing={(e) => { const v = e.nativeEvent.text.trim(); if (v !== (s.notes ?? "")) call("session.update", { sessionId: id, patch: { notes: v || null } }); }} />
          <Pressable testID="session-date-input" accessibilityRole="button" accessibilityLabel={`Session start ${fmtDate(s.startedAt)} ${fmtTime(s.startedAt)}. Edit to backdate`} onPress={() => setDateSheet(true)}
            style={{ minHeight: 48, flexDirection: "row", alignItems: "center", gap: 8 }}>
            <CalendarBlank size={20} color={c.text2} />
            <Text>{fmtDate(s.startedAt)} · {fmtTime(s.startedAt)}</Text>
          </Pressable>
        </View>
      ) : null}

      <View testID="history-totals" accessible accessibilityLabel={`${fmtDuration(d.totals.durationMs)}, ${d.totals.setCount} sets, ${fmtVolume(d.totals.volumeKg, u)}, ${d.totals.prCount} records`} style={{ flexDirection: "row", gap: 8 }}>
        {[["Time", fmtDuration(d.totals.durationMs)], ["Sets", String(d.totals.setCount)], ["Volume", fmtVolume(d.totals.volumeKg, u)]].map(([l, v]) => (
          <View key={l} style={{ flex: 1, padding: 12, borderRadius: radius.md, backgroundColor: c.subtle, gap: 2 }}>
            <Text variant="label" tone="secondary">{l}</Text>
            <Text variant="bodyStrong" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ fontVariant: ["tabular-nums"] }}>{v}</Text>
          </View>
        ))}
      </View>

      {conds.length > 0 ? <Text testID="history-conditions" tone="secondary" style={{ fontVariant: ["tabular-nums"] }}>{conds.map((x) => `${x.name}: ${String(x.value)}${x.unit ? ` ${x.unit}` : ""}`).join(" · ")}</Text> : null}
      {!edit && s.notes ? <Card><Text variant="label" tone="secondary">NOTES</Text><Text>{s.notes}</Text></Card> : null}

      <Photos d={d} edit={edit} />

      {d.vsPlan && d.vsPlan.length > 0 ? (
        <Card>
          <Text variant="heading">Done against the plan</Text>
          {d.vsPlan.map((r) => (
            <Text key={r.exerciseName} variant="label" tone="secondary" style={{ fontVariant: ["tabular-nums"], minHeight: 28 }}>
              {r.exerciseName}: {r.doneSets}{r.plannedSets != null ? ` of ${r.plannedSets}` : ""} sets{r.topLoadKg != null ? ` · top ${displayWeight(r.topLoadKg, u)}\u00a0${unitLabel(u)}` : ""}
            </Text>
          ))}
        </Card>
      ) : null}

      <View style={{ gap: 12 }}>
        {d.blocks.map((b) => (
          <Card key={b.id} padded={false}>
            <View style={{ padding: 16, paddingBottom: 8, flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <ListName variant="heading" style={{ flex: 1 }}>{b.exercise.name}</ListName>
              {edit ? <IconButton testID={`block-remove-${b.id}`} icon={Trash} label={`Remove ${b.exercise.name}`} onPress={() => setRmBlock(b.id)} />
                : <Text variant="label" tone="secondary">{workCount(b.sets)} {workCount(b.sets) === 1 ? "set" : "sets"}</Text>}
            </View>
            {b.prs.length > 0 ? <Text variant="label" tone="accent" style={{ paddingHorizontal: 16 }}>{b.prs.map((p) => plainWords(p.label)).join(" · ")}</Text> : null}
            {b.sets.length === 0 ? <Text tone="secondary" style={{ padding: 16 }}>No sets logged.</Text> : b.sets.map((set) => { const n = [...new Set(b.sets.filter((x) => x.setType !== "warmup").map((x) => x.setNo))].sort((a, z) => a - z).indexOf(set.setNo) + 1; return (
              <Pressable key={set.id} testID={edit ? `set-edit-${set.id}` : undefined} disabled={!edit} onPress={() => setSetSheet({ set, n })} accessibilityRole={edit ? "button" : undefined}
                accessibilityLabel={`${set.setType === "warmup" ? "Warm-up" : `Set ${n}`}${set.side ? ` ${set.side}` : ""}, ${setLine(set, u)}${set.rir != null ? `, ${repsLeft(set.rir)}` : ""}${edit ? ". Edit" : ""}`}
                style={({ pressed }) => ({ minHeight: 48, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, backgroundColor: edit && pressed ? c.hover : "transparent" })}>
                <Text tone="secondary" style={{ width: 40, fontVariant: ["tabular-nums"] }}>{set.setType === "warmup" ? "W" : n}{set.side ? ` ${set.side === "left" ? "L" : "R"}` : ""}</Text>
                <Text variant="bodyStrong" style={{ flex: 1, fontVariant: ["tabular-nums"] }}>{setLine(set, u)}</Text>
                <Text tone="secondary" style={{ fontVariant: ["tabular-nums"] }}>{set.rir != null ? repsLeft(set.rir) : ""}</Text>
                {edit ? <PencilSimple size={18} color={c.text2} /> : null}
              </Pressable>
            ); })}
            {edit ? <Button testID={`block-add-set-${b.id}`} label="Add set" kind="ghost" icon={<Plus size={20} color={c.text} />} style={{ marginHorizontal: 8 }} onPress={() => addSet(b)} /> : null}
            {b.note ? <Text variant="label" tone="secondary" style={{ padding: 16 }}>{b.note}</Text> : null}
            <View style={{ height: 8 }} />
          </Card>
        ))}
      </View>

      {edit ? <Button testID="history-add-exercise" label="Add exercise" kind="ghost" full icon={<Plus size={20} color={c.text} />} onPress={() => setPicker(true)} /> : null}

      <Sheet visible={menu} onClose={() => setMenu(false)}>
        <MenuRow testID="menu-edit" title="Edit workout" left={<PencilSimple size={22} color={c.text} />} onPress={() => { setMenu(false); setEdit(true); }} />
        <MenuRow testID="copy-workout-btn" title={busy ? "Copying…" : "Copy workout"} left={<Copy size={22} color={c.text} />} onPress={() => { if (noBlocks) return; setMenu(false); copyWorkout(); }} />
        <MenuRow testID="save-as-routine-btn" title="Save as routine" left={<ListPlus size={22} color={c.text} />} onPress={() => { if (noBlocks) return; setMenu(false); setRoutineName(s.title ?? ""); setSaveRoutine(true); }} />
        <MenuRow testID="history-share-btn" title="Share as image" left={<ShareNetwork size={22} color={c.text} />} onPress={() => { setMenu(false); setShare(true); }} />
        <MenuRow testID="history-delete" title="Delete workout" left={<Trash size={22} color={c.danger} />} onPress={() => { setMenu(false); setConfirm(true); }} />
      </Sheet>

      <SetEditSheet entry={setSheet} units={d.units.weight} onClose={() => setSetSheet(null)}
        onSave={(patch) => { try { call("set.update", { setId: setSheet!.set.id, patch }); } catch (e) { setError(errText(e)); } setSetSheet(null); }}
        onDelete={() => deleteSet(setSheet!.set.id, setSheet!.n)} />
      <ExercisePicker visible={picker} onClose={() => setPicker(false)} onPick={(e) => { setPicker(false); try { call("session.addExercise", { sessionId: id, exerciseId: e.id }); } catch (er) { setError(errText(er)); } }} />
      <Dialog visible={rmBlock != null} onClose={() => setRmBlock(null)} title="Remove this exercise?" body="Its logged sets are removed from this workout." confirm="Remove" danger onConfirm={() => { try { call("session.deleteBlock", { sessionExerciseId: rmBlock! }); } catch (e) { setError(errText(e)); } }} />
      <Dialog visible={confirm} onClose={() => setConfirm(false)} title="Delete this workout?" body="The workout and its sets disappear from history and findings. Nothing is destroyed on the server." confirm="Delete session" danger onConfirm={doDelete} />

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
function Photos({ d, edit }: { d: HistoryDetailView; edit: boolean }) {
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
  function move(i: number, dir: -1 | 1) {
    const ids = d.media.map((m) => m.id);
    const j = i + dir;
    [ids[i], ids[j]] = [ids[j]!, ids[i]!];
    try { call("media.reorderSession", { sessionId: d.session.id, ids }); } catch (e) { setErr(errText(e)); }
  }
  if (d.media.length === 0 && d.session.endedAt == null) return null;
  return (
    <View style={{ gap: 8 }}>
      <View testID="history-photos" style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        {d.media.map((m, i) => {
          return (
            <View key={m.id} style={{ width: 104, height: 104, borderRadius: radius.md, backgroundColor: c.hover, overflow: "hidden" }}>
              <PhotoImg path={m.path} i={i} />
              {edit && i > 0 ? <Pressable testID={`photo-left-${i}`} accessibilityRole="button" accessibilityLabel={`Move photo ${i + 1} earlier`} onPress={() => move(i, -1)}
                style={{ position: "absolute", bottom: 0, left: 0, width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
                <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: c.bg, alignItems: "center", justifyContent: "center" }}><ArrowLeft size={16} color={c.text} /></View></Pressable> : null}
              {edit && i < d.media.length - 1 ? <Pressable testID={`photo-right-${i}`} accessibilityRole="button" accessibilityLabel={`Move photo ${i + 1} later`} onPress={() => move(i, 1)}
                style={{ position: "absolute", bottom: 0, right: 0, width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
                <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: c.bg, alignItems: "center", justifyContent: "center" }}><ArrowRight size={16} color={c.text} /></View></Pressable> : null}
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

function MenuRow({ title, left, onPress, testID }: { title: string; left: React.ReactNode; onPress: () => void; testID: string }) {
  const { c } = useTheme();
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={title} onPress={onPress}
      style={({ pressed }) => ({ minHeight: 52, flexDirection: "row", alignItems: "center", gap: 16, paddingHorizontal: 4, borderRadius: radius.md, backgroundColor: pressed ? c.hover : "transparent" })}>
      {left}
      <Text variant="bodyStrong">{title}</Text>
    </Pressable>
  );
}

type SetRow = HistoryDetailView["blocks"][number]["sets"][number];
const KG_PER_LB = 0.45359237;
const parseNum = (s: string): number | null => { const v = Number(s.replace(",", ".")); return s.trim() === "" || !Number.isFinite(v) ? null : v; };

/** One sheet to correct a logged set: weight, reps, RIR; delete behind the same sheet. */
function SetEditSheet({ entry, units, onClose, onSave, onDelete }: { entry: { set: SetRow; n: number } | null; units: "kg" | "lb"; onClose: () => void; onSave: (p: { weightKg: number | null; reps: number | null; rir: number | null }) => void; onDelete: () => void }) {
  const [w, setW] = useState("");
  const [r, setR] = useState("");
  const [rir, setRir] = useState("");
  const [confirm, setConfirm] = useState(false);
  const key = entry?.set.id;
  useEffect(() => { if (!confirm) return; const t = setTimeout(() => setConfirm(false), 3000); return () => clearTimeout(t); }, [confirm]);
  useEffect(() => {
    if (!entry) return;
    setConfirm(false);
    setW(entry.set.weightKg == null ? "" : String(displayWeight(entry.set.weightKg, units)));
    setR(entry.set.reps == null ? "" : String(entry.set.reps));
    setRir(entry.set.rir == null ? "" : String(entry.set.rir));
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Sheet visible={entry != null} onClose={onClose} title={!entry ? "" : entry.n > 0 ? `Set ${entry.n}` : "Warm-up"}>
      <View style={{ flexDirection: "row", gap: 12 }}>
        <View style={{ flex: 1 }}><TextField testID="set-edit-weight" label={`Weight (${unitLabel(units)})`} value={w} onChangeText={setW} keyboardType="decimal-pad" selectTextOnFocus /></View>
        <View style={{ flex: 1 }}><TextField testID="set-edit-reps" label="Reps" value={r} onChangeText={setR} keyboardType="number-pad" selectTextOnFocus /></View>
        <View style={{ flex: 1 }}><View style={{ flexDirection: "row", alignItems: "center", justifyContent: "flex-end" }}><InfoTip id="rir" /></View><TextField testID="set-edit-rir" label="Reps left" value={rir} onChangeText={setRir} keyboardType="decimal-pad" selectTextOnFocus /></View>
      </View>
      <Button testID="set-edit-save" full label="Save" kind="fern" onPress={() => { const wv = parseNum(w); onSave({ weightKg: wv == null ? null : units === "lb" ? wv * KG_PER_LB : wv, reps: parseNum(r), rir: parseNum(rir) }); }} />
      <Button testID="set-edit-delete" full label={confirm ? "Delete? tap again" : "Delete set"} kind="ghost" onPress={() => (confirm ? onDelete() : setConfirm(true))} />
    </Sheet>
  );
}
