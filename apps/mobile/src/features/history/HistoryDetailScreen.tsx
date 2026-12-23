import { DateTimePicker } from "@expo/ui/community/datetime-picker";
import { useRouter } from "expo-router";
import { ArrowLeft, ArrowRight, Camera, CalendarBlank, Copy, DotsThree, ListPlus, Plus, ShareNetwork, Trash, X } from "phosphor-react-native";
import { randomUUID } from "expo-crypto";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useEffect, useRef, useState } from "react";
import { Pressable, View, useWindowDimensions } from "react-native";
import { useCall, useEngine, useEngineInstance, type EngineError, type HistoryDetailView, type Id, type NewRoutineInput } from "../../engine";
import { radius, useTheme } from "../../theme";
import { Button, Card, EmptyState, IconButton, NavGroup, Sheet, Switch2, Text, TextField, TextScaleCap, useToast, ListName, Page, MenuRow, confirmDestructive } from "../../ui";
import { SetValues, type FieldKey, type LoggerValues } from "../logger";
import { ExercisePicker } from "../library/Picker";
import { fmtDate, fmtDuration, fmtTime, fmtVolume, setLine, liftDone } from "./format";
import { movedTimes, setPatch } from "./logic";
import { useMediaUrl } from "../media/useMediaUrl";
import { fieldsOf, rirOf, rirValue, valuesOfSet } from "../session/model";
import { plainWords } from "../words";
import { PostSaveSummary } from "./PostSaveSummary";
import { SharePanel } from "./SharePanel";
import { useStartWorkout } from "../session/start";
import { AFTER_SHEET_MS } from "./nav";

const MAX_PHOTOS = 3;
const errText = (e: unknown) => (e as EngineError | undefined)?.message ?? "Something went wrong. Try again.";
type Block = HistoryDetailView["blocks"][number];
type SetRow = Block["sets"][number];

/** Working sets only: warm-ups are listed but never counted. */
const workCount = (sets: Block["sets"]) => groupSets(sets).filter((g) => g.setType !== "warmup").length;

export function HistoryDetailScreen({ id, summary }: { id: Id; summary: boolean }) {
  const { c } = useTheme();
  const router = useRouter();
  const call = useCall();
  const toast = useToast();
  const startWorkout = useStartWorkout();
  const { data: d } = useEngine("history.detail", { sessionId: id });
  const photos = usePhotos(d ?? null);
  const [showSummary, setShowSummary] = useState(summary);
  const [saveRoutine, setSaveRoutine] = useState(false);
  const [routineName, setRoutineName] = useState("");
  const [share, setShare] = useState(false);
  const [dateSheet, setDateSheet] = useState(false);
  const big = useWindowDimensions().fontScale > 1.3;
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [edit, setEdit] = useState(false);
  const [setSheet, setSetSheet] = useState<{ set: SetRow; n: number; type: string } | null>(null);
  const [picker, setPicker] = useState(false);

  if (!d) {
    return (
      <Page fallback="/history" testID="screen-history-detail" title="Workout">
        <EmptyState title="Workout not found" body="It may have been deleted." action="Back to history" onAction={() => router.replace("/history")} />
      </Page>
    );
  }
  const u = d.units.weight;
  const s = d.session;
  const noBlocks = d.blocks.length === 0;
  const attempt = (fn: () => void) => { setError(null); try { fn(); } catch (e) { setError(errText(e)); } };

  const askDelete = () => confirmDestructive({
    title: "Delete this workout?", message: "It leaves History and Progress.", action: "Delete workout",
    onConfirm: () => { setMenu(false); attempt(() => { call("session.delete", { sessionId: id }); router.replace("/history"); toast("Workout deleted"); }); },
  });
  const askRemove = (b: Block) => confirmDestructive({
    title: `Remove ${b.exercise.name}?`, message: "Its logged sets are removed from this workout.", action: "Remove exercise",
    onConfirm: () => attempt(() => call("session.deleteBlock", { sessionExerciseId: b.id })),
  });

  function doSaveRoutine() {
    const input: NewRoutineInput = {
      name: routineName.trim() || s.title || "New routine",
      exercises: d!.blocks.map((b, i) => ({
        exerciseId: b.exercise.id, orderIndex: i, supersetGroup: b.supersetGroup, restSec: b.restSec ?? null, note: b.note,
        sets: groupSets(b.sets).map((x, si) => ({ setNo: si, setType: x.setType, targetWeightKg: x.weightKg, targetReps: x.reps, targetRepsMax: null, targetDurationSec: x.durationSec, targetDistanceM: x.distanceM, targetRirMin: x.rir ?? x.rirMin ?? null, targetRirMax: x.rir ?? x.rirMax ?? null, laterality: b.exercise.laterality })),
      })),
    };
    attempt(() => { call("routine.create", { input }); setSaveRoutine(false); toast("Routine created"); });
  }

  function doAgain() {
    setMenu(false);
    // after the menu has closed: iOS cannot present the workout while a sheet is still closing
    setTimeout(() => attempt(() => startWorkout(() => {
      const n = call("session.start", { title: s.title });
      for (const b of d!.blocks) {
        const bid = call("session.addExercise", { sessionId: n.id, exerciseId: b.exercise.id });
        // seed: carry the source block's rest, superset, note and its working-set targets so the new session prefills the same values
        const work = groupSets(b.sets).filter((x) => x.setType !== "warmup");
        const top = work.reduce<number | null>((m, x) => (x.weightKg != null && (m == null || x.weightKg > m) ? x.weightKg : m), null);
        const reps = work.map((x) => x.reps).filter((x): x is number => x != null);
        call("session.updateBlock", { sessionExerciseId: bid, patch: { supersetGroup: b.supersetGroup, restSec: b.restSec ?? null, note: b.note, plannedSets: work.length || null, plannedLoadKg: top, plannedRepsMin: reps.length ? Math.min(...reps) : null, plannedRepsMax: reps.length ? Math.max(...reps) : null } });
      }
      return n;
    })), AFTER_SHEET_MS);
  }

  function addSet(b: Block) {
    const g = groupSets(b.sets);
    const last = g[g.length - 1];
    const setNo = (b.sets.reduce((m, x) => Math.max(m, x.setNo), -1)) + 1;
    attempt(() => call("set.log", { sessionExerciseId: b.id, id: randomUUID(), setNo, set: { weightKg: last?.weightKg ?? null, reps: last?.reps ?? null, rir: last?.rir ?? null, durationSec: last?.durationSec ?? null, distanceM: last?.distanceM ?? null } }));
  }

  function deleteSet(setId: Id, n: number) {
    setSetSheet(null);
    attempt(() => {
      call("set.delete", { setId });
      toast(n > 0 ? `Set ${n} deleted` : "Warm-up deleted", () => attempt(() => call("set.restore", { setId })));
    });
  }

  const conds = d.conditions.filter((x) => x.value != null && x.value !== "");
  const title = s.title ?? "Workout";
  return (
    <Page fallback="/history" testID="screen-history-detail" title={title} subtitle={`${fmtDate(s.startedAt)} · ${fmtTime(s.startedAt)}`}
      right={edit ? <Button testID="history-edit-done" label="Done" kind="ghost" onPress={() => setEdit(false)} /> : <>
        <Button testID="history-edit" label="Edit" kind="ghost" onPress={() => setEdit(true)} />
        <IconButton testID="history-menu-btn" icon={DotsThree} label={`More options for ${title}`} onPress={() => setMenu(true)} />
      </>}>
      {error ? <Text tone="danger" accessibilityRole="alert">{error}</Text> : null}

      {edit ? (
        <View style={{ gap: 8 }}>
          <AutoField testID="edit-title" label="Title" saved={s.title} placeholder="Workout" onSave={(v) => attempt(() => call("session.update", { sessionId: id, patch: { title: v } }))} />
          <Pressable testID="session-date-input" accessibilityRole="button" accessibilityLabel={`Date and time, ${fmtDate(s.startedAt)} ${fmtTime(s.startedAt)}`} onPress={() => setDateSheet(true)}
            style={{ minHeight: 48, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, borderRadius: radius.md, backgroundColor: c.secondary }}>
            <CalendarBlank size={20} color={c.text2} />
            <Text style={{ flex: 1 }}>{fmtDate(s.startedAt)} · {fmtTime(s.startedAt)}</Text>
          </Pressable>
          <AutoField testID="edit-notes" label="Workout note" saved={s.notes} placeholder="How it went" multiline onSave={(v) => attempt(() => call("session.update", { sessionId: id, patch: { notes: v } }))} />
        </View>
      ) : null}

      {!edit ? (
        <View testID="history-totals" accessible accessibilityLabel={`${fmtDuration(d.totals.durationMs)}, ${d.totals.setCount} sets, ${fmtVolume(d.totals.volumeKg, u)}, ${d.totals.prCount} records`} style={{ flexDirection: big ? "column" : "row", gap: 8 }}>
          {[["Time", fmtDuration(d.totals.durationMs)], ["Sets", String(d.totals.setCount)], ["Volume", fmtVolume(d.totals.volumeKg, u)]].map(([l, v]) => <Tile key={l} label={l!} value={v!} big={big} />)}
        </View>
      ) : null}

      {edit ? <ConditionFields d={d} onChange={(metricId, v) => attempt(() => call("session.update", { sessionId: id, patch: { conditionValues: { ...s.conditionValues, [metricId]: v } } }))} />
        : conds.length > 0 ? (
          <View testID="history-conditions" style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {conds.map((x) => <Tile key={x.metricId} label={x.name} value={x.value === true ? "Yes" : x.value === false ? "No" : `${String(x.value)}${x.unit ? ` ${x.unit}` : ""}`} wide />)}
          </View>
        ) : null}
      {!edit && s.notes ? <Card><Text variant="label" tone="secondary">Workout note</Text><Text>{s.notes}</Text></Card> : null}

      <Photos d={d} edit={edit} photos={photos} />

      <View style={{ gap: 12 }}>
        {d.blocks.map((b, bi) => {
          const numbers = [...new Set(b.sets.filter((x) => x.setType !== "warmup").map((x) => x.setNo))].sort((a, z) => a - z);
          return (
            <Card key={b.id} padded={false}>
              <View style={{ padding: 16, paddingBottom: 8, flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <ListName variant="heading" style={{ flex: 1, minWidth: 160 }}>{b.exercise.name}</ListName>
                {edit ? <IconButton testID={`block-remove-${b.id}`} icon={Trash} label={`Remove ${b.exercise.name}`} onPress={() => askRemove(b)} />
                  : <Text variant="label" tone="secondary">{liftDone(workCount(b.sets), b.sets.length > 0, d.vsPlan?.[bi]?.plannedSets)}</Text>}
              </View>
              {b.prs.length > 0 ? <Text variant="label" tone="accent" style={{ paddingHorizontal: 16 }}>{b.prs.map((p) => plainWords(p.label)).join(" · ")}</Text> : null}
              {b.sets.map((set) => {
                const n = numbers.indexOf(set.setNo) + 1;
                const line = setLine(set, u, b.exercise.exerciseType, d.units.distance);
                const rir = set.setType === "warmup" ? null : rirOf(set);
                return (
                  <Pressable key={set.id} testID={`set-edit-${set.id}`} onPress={() => setSetSheet({ set, n, type: b.exercise.exerciseType })} accessibilityRole="button"
                    accessibilityLabel={`${set.setType === "warmup" ? "Warm-up" : `Set ${n}`}${set.side ? ` ${set.side}` : ""}, ${line}${rir != null ? `, ${rirValue(rir)}` : ""}. Edit`}
                    style={({ pressed }) => ({ minHeight: 48, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 4, backgroundColor: pressed ? c.hover : "transparent" })}>
                    <Text tone="secondary" style={{ minWidth: 40, fontVariant: ["tabular-nums"] }}>{set.setType === "warmup" ? "W" : n}{set.side ? ` ${set.side === "left" ? "L" : "R"}` : ""}</Text>
                    <Text variant="bodyStrong" style={{ flex: 1, fontVariant: ["tabular-nums"] }}>{line}</Text>
                    <Text tone="secondary" style={{ fontVariant: ["tabular-nums"] }}>{rir != null ? rirValue(rir) : ""}</Text>
                  </Pressable>
                );
              })}
              {edit ? <Button testID={`block-add-set-${b.id}`} label="Add set" kind="ghost" full icon={<Plus size={20} color={c.text} />} style={{ marginHorizontal: 8 }} onPress={() => addSet(b)} /> : null}
              {b.note ? <Text variant="label" tone="secondary" style={{ padding: 16 }}>{b.note}</Text> : null}
              <View style={{ height: 8 }} />
            </Card>
          );
        })}
      </View>

      {edit ? <Button testID="history-add-exercise" label="Add exercise" kind="ghost" full icon={<Plus size={20} color={c.text} />} onPress={() => setPicker(true)} /> : null}

      <Sheet visible={menu} onClose={() => setMenu(false)} title={title} scroll>
        <NavGroup>
          {noBlocks ? null : <MenuRow testID="copy-workout-btn" label="Do this workout again" icon={Copy} onPress={doAgain} />}
          {noBlocks ? null : <MenuRow testID="save-as-routine-btn" label="Save as routine" icon={ListPlus} onPress={() => { setMenu(false); setRoutineName(s.title ?? ""); setSaveRoutine(true); }} />}
          <MenuRow testID="history-share-btn" label="Share" icon={ShareNetwork} onPress={() => { setMenu(false); setShare(true); }} />
          {d.media.length < MAX_PHOTOS ? <MenuRow testID="menu-add-photo" label="Add photo" icon={Camera} onPress={() => { setMenu(false); setTimeout(() => void photos.add(), AFTER_SHEET_MS); }} /> : null}
        </NavGroup>
        <View style={{ marginTop: 8 }}>
          <NavGroup><MenuRow testID="history-delete" label="Delete workout" icon={Trash} danger onPress={askDelete} /></NavGroup>
        </View>
      </Sheet>

      <SetEditSheet entry={setSheet} units={d.units} onClose={() => setSetSheet(null)}
        onSave={(setId, patch) => { if (Object.keys(patch).length) attempt(() => call("set.update", { setId, patch })); setSetSheet(null); }}
        onDelete={deleteSet} />
      <ExercisePicker visible={picker} onClose={() => setPicker(false)} onPick={(e) => { setPicker(false); attempt(() => call("session.addExercise", { sessionId: id, exerciseId: e.id })); }} />

      <Sheet visible={saveRoutine} onClose={() => setSaveRoutine(false)} title="Save as routine"
        footer={<Button testID="save-as-routine-confirm" full label="Create routine" icon={<ListPlus size={20} color={c.onAccent} />} disabled={noBlocks} onPress={doSaveRoutine} />}>
        <TextField testID="routine-name-input" label="Routine name" value={routineName} onChangeText={setRoutineName} placeholder="Routine name" autoFocus />
      </Sheet>

      <Sheet visible={share} onClose={() => setShare(false)} title="Share" scroll>
        <SharePanel sessionId={id} filename={`workout-${id.slice(0, 8)}`} testID="share-export" />
      </Sheet>

      <DateSheet visible={dateSheet} onClose={() => setDateSheet(false)} startedAt={s.startedAt} onSave={(ms) => { setDateSheet(false); attempt(() => call("session.update", { sessionId: id, patch: movedTimes(s, ms, Date.now()) })); }} />
      {showSummary ? <PostSaveSummary sessionId={id} onDismiss={() => { setShowSummary(false); router.setParams({ summary: undefined }); }} /> : null}
    </Page>
  );
}

function Tile({ label, value, big, wide }: { label: string; value: string; big?: boolean; wide?: boolean }) {
  const { c } = useTheme();
  return (
    <View accessible accessibilityLabel={`${label} ${value}`} style={{ ...(wide ? { flexGrow: 1, minWidth: 104 } : big ? { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 8 } : { flex: 1 }), padding: 12, borderRadius: radius.md, backgroundColor: c.subtle, gap: 2 }}>
      <Text variant="label" tone="secondary">{label}</Text>
      <Text variant="bodyStrong" style={{ fontVariant: ["tabular-nums"] }} {...(big || wide ? {} : { numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.8 })}>{value}</Text>
    </View>
  );
}

/** A field that saves itself: on leaving it, and when Done or Back takes it off screen mid-typing. */
function AutoField({ saved, onSave, ...p }: { saved: string | null; onSave: (v: string | null) => void; testID: string; label: string; placeholder: string; multiline?: boolean }) {
  const [text, setText] = useState(saved ?? "");
  const live = useRef({ text, saved, onSave });
  live.current = { text, saved, onSave };
  const flush = () => {
    const v = live.current.text.trim() || null;
    if (v === live.current.saved) return;
    live.current.saved = v;
    live.current.onSave(v);
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs only when what it loads changes
  useEffect(() => flush, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <TextField {...p} value={text} onChangeText={setText} onEndEditing={flush} />;
}

/** What was recorded about the day, editable the way it was entered. */
function ConditionFields({ d, onChange }: { d: HistoryDetailView; onChange: (metricId: Id, v: string | number | boolean | null) => void }) {
  const { data: metrics } = useEngine("metric.list", {});
  if (d.conditions.length === 0) return null;
  return (
    <View testID="history-condition-fields" style={{ gap: 8 }}>
      {d.conditions.map((x) => {
        const type = metrics?.find((m) => m.id === x.metricId)?.type ?? (typeof x.value === "boolean" ? "checkbox" : typeof x.value === "number" ? "number" : "text");
        if (type === "checkbox") return <Switch2 key={x.metricId} testID={`condition-${x.metricId}`} label={x.name} value={x.value === true} onChange={(v) => onChange(x.metricId, v)} />;
        const numeric = type === "number" || type === "scale";
        return <ConditionInput key={x.metricId} testID={`condition-${x.metricId}`} label={x.unit ? `${x.name} (${x.unit})` : x.name} numeric={numeric} saved={x.value == null ? "" : String(x.value)} onSave={(t) => {
          if (!numeric) return onChange(x.metricId, t || null);
          const n = Number(t.replace(",", "."));
          if (t === "" || Number.isFinite(n)) onChange(x.metricId, t === "" ? null : n);
        }} />;
      })}
    </View>
  );
}

function ConditionInput({ saved, numeric, onSave, ...p }: { saved: string; numeric: boolean; onSave: (t: string) => void; testID: string; label: string }) {
  return <AutoField {...p} saved={saved || null} placeholder="Not logged" onSave={(v) => onSave(v ?? "")} {...(numeric ? { keyboardType: "decimal-pad" as const } : {})} />;
}

/** One row per physical set: a unilateral pair (two rows, one setNo) counts once, the left row is the template. */
function groupSets(sets: HistoryDetailView["blocks"][number]["sets"]) {
  const seen = new Set<number>();
  return sets.filter((s) => (seen.has(s.setNo) ? false : (seen.add(s.setNo), true)));
}

function DateSheet({ visible, onClose, startedAt, onSave }: { visible: boolean; onClose: () => void; startedAt: number; onSave: (ms: number) => void }) {
  const { c, mode } = useTheme();
  const [ms, setMs] = useState(startedAt);
  // closing without saving leaves nothing behind
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs only when what it loads changes
  useEffect(() => { if (visible) setMs(startedAt); }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Sheet visible={visible} onClose={onClose} title="Date and time" scroll footer={<Button testID="date-save" full label="Save" onPress={() => onSave(ms)} />}>
      <DateTimePicker testID="date-picker" value={new Date(ms)} mode="datetime" display="inline" maximumDate={new Date()} accentColor={c.accentText} themeVariant={mode === "night" ? "dark" : "light"} onValueChange={(_, v) => setMs(v.getTime())} />
    </Sheet>
  );
}

/** Add, move and delete session photos (up to 3). Lives in the screen so the menu can add one too. */
function usePhotos(d: HistoryDetailView | null) {
  const call = useCall();
  const eng = useEngineInstance();
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const attempt = (fn: () => void) => { setErr(null); try { fn(); } catch (e) { setErr(errText(e)); } };
  async function add() {
    if (!d) return;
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
    const ids = d!.media.map((m) => m.id);
    const j = i + dir;
    [ids[i], ids[j]] = [ids[j]!, ids[i]!];
    attempt(() => call("media.reorderSession", { sessionId: d!.session.id, ids }));
  }
  const remove = (mediaId: Id) => confirmDestructive({ title: "Delete photo?", action: "Delete photo", onConfirm: () => attempt(() => call("media.deleteSession", { id: mediaId })) });
  return { add, move, remove, err, busy };
}

/** Thumbnails. Delete, reorder and add only while editing. */
function Photos({ d, edit, photos }: { d: HistoryDetailView; edit: boolean; photos: ReturnType<typeof usePhotos> }) {
  const { c } = useTheme();
  const err = photos.err ? <Text variant="label" tone="danger">{photos.err}</Text> : null;
  if (!edit && d.media.length === 0) return err;
  const corner = { position: "absolute" as const, width: 44, height: 44, alignItems: "center" as const, justifyContent: "center" as const };
  const dot = { width: 28, height: 28, borderRadius: 14, backgroundColor: c.bg, alignItems: "center" as const, justifyContent: "center" as const };
  return (
    <View style={{ gap: 8 }}>
      <View testID="history-photos" style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        {d.media.map((m, i) => (
          <View key={m.id} style={{ width: 104, height: 104, borderRadius: radius.md, backgroundColor: c.hover, overflow: "hidden" }}>
            <PhotoImg path={m.path} i={i} />
            {edit && i > 0 ? <Pressable testID={`photo-left-${i}`} accessibilityRole="button" accessibilityLabel={`Move photo ${i + 1} earlier`} onPress={() => photos.move(i, -1)} style={{ ...corner, bottom: 0, left: 0 }}>
              <View style={dot}><ArrowLeft size={16} color={c.text} /></View></Pressable> : null}
            {edit && i < d.media.length - 1 ? <Pressable testID={`photo-right-${i}`} accessibilityRole="button" accessibilityLabel={`Move photo ${i + 1} later`} onPress={() => photos.move(i, 1)} style={{ ...corner, bottom: 0, right: 0 }}>
              <View style={dot}><ArrowRight size={16} color={c.text} /></View></Pressable> : null}
            {edit ? <Pressable testID={`photo-delete-${i}`} accessibilityRole="button" accessibilityLabel={`Delete photo ${i + 1}`} onPress={() => photos.remove(m.id)} style={{ ...corner, top: 0, right: 0 }}>
              <View style={dot}><X size={16} color={c.text} /></View></Pressable> : null}
          </View>
        ))}
        {edit && d.media.length < MAX_PHOTOS ? (
          <Pressable testID="photo-add" accessibilityRole="button" accessibilityLabel="Add photo" disabled={photos.busy} onPress={() => void photos.add()}
            style={{ width: 104, height: 104, borderRadius: radius.md, backgroundColor: c.subtle, alignItems: "center", justifyContent: "center", gap: 4, opacity: photos.busy ? 0.5 : 1 }}>
            <Camera size={28} color={c.accentText} /><Text variant="label" tone="accent" maxFontSizeMultiplier={1.3}>Add photo</Text>
          </Pressable>
        ) : null}
      </View>
      {err}
    </View>
  );
}

function PhotoImg({ path, i }: { path: string; i: number }) {
  const { c } = useTheme();
  const uri = useMediaUrl(path);
  return uri ? <Image source={{ uri }} style={{ width: 104, height: 104 }} accessibilityLabel={`Workout photo ${i + 1}`} /> : <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}><Camera size={28} color={c.text2} /></View>;
}

/** Correct a logged set with the workout's own controls. The trash is up top, away from Save. */
function SetEditSheet({ entry, units, onClose, onSave, onDelete }: { entry: { set: SetRow; n: number; type: string } | null; units: HistoryDetailView["units"]; onClose: () => void; onSave: (setId: Id, p: ReturnType<typeof setPatch>) => void; onDelete: (setId: Id, n: number) => void }) {
  const [v, setV] = useState<LoggerValues>({});
  const [sel, setSel] = useState<FieldKey>("weight");
  const [typing, setTyping] = useState(false);
  const { height } = useWindowDimensions();
  const key = entry?.set.id;
  const fields = entry ? fieldsOf(entry.type, entry.set.setType === "warmup") : [];
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs only when what it loads changes
  useEffect(() => {
    if (!entry) return;
    const all = valuesOfSet(entry.set, units.weight, units.distance);
    setV(Object.fromEntries(fields.map((f) => [f, all[f] ?? null])));
    setSel(fields[0]!);
    setTyping(false);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const name = !entry ? "" : `${entry.n > 0 ? `Set ${entry.n}` : "Warm-up"}${entry.set.side ? `, ${entry.set.side}` : ""}`;
  return (
    <Sheet visible={entry != null} onClose={onClose} title={name} scroll
      footer={<Button testID="set-edit-save" full label="Save" kind="fern" onPress={() => entry && onSave(entry.set.id, setPatch(entry.set, v, units.weight, units.distance))} />}>
      <IconButton testID="set-edit-delete" icon={Trash} label="Delete set" onPress={() => entry && onDelete(entry.set.id, entry.n)} />
      <TextScaleCap value={1.2}>
        <SetValues resetKey={key ?? ""} fields={fields} values={v} unit={units.weight} distanceUnit={units.distance} selected={sel} typing={typing} compact={height < 700}
          onSelect={setSel} onTyping={setTyping} onAdjust={(f, n) => setV((old) => ({ ...old, [f]: n }))} />
      </TextScaleCap>
    </Sheet>
  );
}
