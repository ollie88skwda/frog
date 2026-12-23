import { useEffect, useState } from "react";
import { Image, Pressable, useWindowDimensions, View } from "react-native";
import { Check, PencilSimple } from "phosphor-react-native";
import * as ImagePicker from "expo-image-picker";
import { useCall, useEngine, useEngineInstance, type EngineError, type Id, type SessionView } from "../../engine";
import { edge, hit, radius, useTheme } from "../../theme";
import { Button, NavGroup, Sheet, Stepper, Switch2, Text, TextField } from "../../ui";
import { structureInput, templateChanges } from "./routineDiff";
import { fmtDuration, fmtTime, fmtVolume } from "../history/format";

const MAX_PHOTOS = 3;
const errText = (e: unknown) => {
  const x = e as Partial<EngineError> | null;
  if (x && typeof x.message === "string") return x.code === "OFFLINE_ONLY" ? "Photos need a connection. Try again when you're online." : `${x.message}${x.next ? ` ${x.next}` : ""}`;
  return "Something went wrong. Try again.";
};

export function FinishSheet({ visible, view, onClose, onSaved }: { visible: boolean; view: SessionView; onClose: () => void; onSaved: (sessionId: Id) => void }) {
  const { c } = useTheme();
  const big = useWindowDimensions().fontScale > 1.3;
  const call = useCall();
  const engine = useEngineInstance();
  const s = view.session;
  const [title, setTitle] = useState(s.title ?? "");
  const [notes, setNotes] = useState(s.notes ?? "");
  const [update, setUpdate] = useState(true);
  const [updateStructure, setUpdateStructure] = useState(false);
  const { data: detail } = useEngine("routine.detail", { routineId: (s.routineId ?? "") as Id });
  const changes = s.routineId && detail ? templateChanges(view.blocks, detail) : [];
  const [editStart, setEditStart] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (visible) { setTitle(s.title ?? ""); setNotes(s.notes ?? ""); setError(null); setEditStart(false); }
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  const sets = view.blocks.flatMap((b) => b.sets);
  const working = sets.filter((x) => x.setType !== "warmup");
  const volKg = working.reduce((a, x) => a + (x.weightKg ?? 0) * (x.reps ?? 0), 0);
  const totals = `${working.length} ${working.length === 1 ? "set" : "sets"} · ${fmtVolume(volKg, view.units.weight)} · ${fmtDuration(view.workMs)}`;

  const shiftStart = (min: number) => {
    try { call("session.update", { sessionId: s.id, patch: { startedAt: Math.min(s.startedAt + min * 60_000, Date.now()) } }); setError(null); } catch (e) { setError(errText(e)); }
  };
  const addPhoto = async (camera: boolean) => {
    setError(null);
    try {
      const perm = camera ? await ImagePicker.requestCameraPermissionsAsync() : { granted: true };
      if (!perm.granted) { setError("Camera access is off. Enable it in Settings or pick from your library."); return; }
      const r = camera
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.8 })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8 });
      if (r.canceled || !r.assets[0]) return;
      await engine.callAsync("media.putSessionPhoto", { sessionId: s.id, fileUri: r.assets[0].uri, position: view.media.length });
    } catch (e) { setError(errText(e)); }
  };
  const removePhoto = (id: Id) => { try { call("media.deleteSession", { id }); } catch (e) { setError(errText(e)); } };

  const save = () => {
    setBusy(true); setError(null);
    try {
      call("session.finish", { sessionId: s.id, input: { title: title.trim() || null, notes: notes.trim() || null, updateRoutineValues: s.routineId ? update : false } });
      if (s.routineId && updateStructure && detail && changes.length) call("routine.update", { routineId: s.routineId, input: structureInput(view.blocks, detail) });
      onSaved(s.id);
    } catch (e) { setError(errText(e)); } finally { setBusy(false); }
  };
  const row = { minHeight: 48, flexDirection: "row" as const, alignItems: "center" as const, justifyContent: "space-between" as const, gap: 12 };

  return (
    <Sheet visible={visible} onClose={onClose} title="Finish workout" scroll
      footer={<Button testID="finish-confirm" label="Save workout" full loading={busy} onPress={save} />}>
      <View testID="finish-summary" accessible accessibilityLabel={totals}>
        <Text variant="num">{totals}</Text>
      </View>
      {/* Asked first: on a small phone it was below the fold, and Save was pressed without seeing it. */}
      {changes.length ? (
        <View testID="finish-template-changes" style={{ gap: 12, borderRadius: radius.lg, borderWidth: edge, borderColor: c.border, backgroundColor: c.surface, padding: 16 }}>
          <Text variant="bodyStrong">Change your routine too?</Text>
          <Text variant="caption" tone="secondary">Today was different from the plan:</Text>
          {changes.map((x) => <Text key={x} variant="label" weight="regular" tone="secondary">• {x}</Text>)}
          <View style={{ flexDirection: big ? "column" : "row", gap: 8 }}>
            <Button testID="finish-update-structure" label="Change routine" kind="ghost" icon={updateStructure ? <Check size={18} color={c.accentText} weight="bold" /> : undefined} onPress={() => setUpdateStructure(true)} style={{ ...(big ? { alignSelf: "stretch" } : { flex: 1 }), ...(updateStructure ? { backgroundColor: c.accentSoft } : null) }} />
            <Button testID="finish-keep-original" label="Only today" kind="ghost" icon={updateStructure ? undefined : <Check size={18} color={c.accentText} weight="bold" />} onPress={() => setUpdateStructure(false)} style={{ ...(big ? { alignSelf: "stretch" } : { flex: 1 }), ...(updateStructure ? null : { backgroundColor: c.accentSoft }) }} />
          </View>
        </View>
      ) : null}
      <TextField testID="finish-title" label="Title" value={title} onChangeText={setTitle} placeholder="Workout" returnKeyType="done" />
      <View>
        <View style={row}>
          <Text variant="label" tone="secondary">Started</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={`Started ${fmtTime(s.startedAt)}, edit`} onPress={() => setEditStart((v) => !v)} style={{ minHeight: hit, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, borderRadius: radius.sm, backgroundColor: c.secondary }}>
            <Text variant="bodyStrong" style={{ fontVariant: ["tabular-nums"] }}>{fmtTime(s.startedAt)}</Text><PencilSimple size={18} color={c.text} />
          </Pressable>
        </View>
        {editStart ? (
          <NavGroup>
            <Stepper label="Hour" value={new Date(s.startedAt).toLocaleTimeString([], { hour: "numeric" })} onMinus={() => shiftStart(-60)} onPlus={() => shiftStart(60)} />
            <Stepper label="Minutes" value={String(new Date(s.startedAt).getMinutes()).padStart(2, "0")} onMinus={() => shiftStart(-5)} onPlus={() => shiftStart(5)} />
          </NavGroup>
        ) : null}
      </View>
      <TextField testID="finish-notes" label="Notes" value={notes} onChangeText={setNotes} placeholder="How did it go?" multiline style={{ minHeight: 72, textAlignVertical: "top" }} />
      <View style={{ gap: 8 }}>
        <Text variant="label" tone="secondary">Photos ({view.media.length}/{MAX_PHOTOS})</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {view.media.map((m) => {
            let uri: string | null = null;
            try { uri = call("media.url", { path: m.path }); } catch { uri = null; }
            return (
              <View key={m.id} style={{ width: 88, height: 88, borderRadius: radius.md, overflow: "hidden", backgroundColor: c.subtle }}>
                {uri ? <Image source={{ uri }} style={{ width: 88, height: 88 }} accessibilityIgnoresInvertColors /> : null}
                <Pressable accessibilityRole="button" accessibilityLabel="Remove photo" onPress={() => removePhoto(m.id)} style={{ position: "absolute", top: 0, right: 0, width: hit, height: hit, alignItems: "flex-end", padding: 8 }}>
                  <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: c.scrim, alignItems: "center", justifyContent: "center" }}><Text variant="caption" style={{ color: "#fff" }}>✕</Text></View>
                </Pressable>
              </View>
            );
          })}
        </View>
        {view.media.length < MAX_PHOTOS ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            <Button label="Add photo" kind="ghost" onPress={() => addPhoto(false)} />
            <Button label="Take photo" kind="ghost" onPress={() => addPhoto(true)} />
          </View>
        ) : null}
      </View>
      {s.routineId ? (
        <Switch2 first testID="finish-update-routine" label="Start from today's weights" sub="Next time this routine shows the weights and reps you did today." value={update} onChange={setUpdate} />
      ) : null}
      {error ? <Text variant="label" tone="danger" accessibilityLiveRegion="polite">{error}</Text> : null}
    </Sheet>
  );
}
