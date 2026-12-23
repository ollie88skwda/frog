import { useEffect, useRef, useState } from "react";
import { ActionSheetIOS, Image, Platform, Pressable, View } from "react-native";
import { X } from "phosphor-react-native";
import * as ImagePicker from "expo-image-picker";
import { useCall, useEngine, useEngineInstance, type EngineError, type Id, type SessionView } from "../../engine";
import { hit, radius, useTheme } from "../../theme";
import { Button, confirmDestructive, NavGroup, Sheet, Stepper, Switch2, Text, TextField } from "../../ui";
import { structureInput, templateChanges } from "./routineDiff";
import { fmtDuration, fmtVolume } from "../history/format";
import { finishEnd, setsDone } from "./logic";
import { Started } from "./Started";

const MAX_PHOTOS = 3;
const errText = (e: unknown) => {
  const x = e as Partial<EngineError> | null;
  if (x && typeof x.message === "string") return x.code === "OFFLINE_ONLY" ? "Photos need a connection. Try again when you're online." : `${x.message}${x.next ? ` ${x.next}` : ""}`;
  return "Something went wrong. Try again.";
};

export function FinishSheet({ visible, view, onClose, onSaved }: { visible: boolean; view: SessionView; onClose: () => void; onSaved: (sessionId: Id) => void }) {
  const { c } = useTheme();
  const call = useCall();
  const engine = useEngineInstance();
  const s = view.session;
  const [asked, setAsked] = useState(false); // the engine refused to finish without an end
  const past = view.finishNeedsEndedAt === true || asked;
  const [title, setTitle] = useState(s.title ?? "");
  const [notes, setNotes] = useState(s.notes ?? "");
  const [update, setUpdate] = useState(true);
  const [updateStructure, setUpdateStructure] = useState(false);
  const [minutes, setMinutes] = useState(60);
  const { data: detail } = useEngine("routine.detail", { routineId: (s.routineId ?? "") as Id });
  const changes = s.routineId && detail ? templateChanges(view.blocks, detail) : [];
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (visible) { setTitle(s.title ?? ""); setNotes(s.notes ?? ""); setError(null); }
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  const sets = view.blocks.flatMap((b) => b.sets);
  const working = sets.filter((x) => x.setType !== "warmup");
  const count = view.blocks.reduce((a, b) => a + setsDone(b), 0);
  const volKg = working.reduce((a, x) => a + (x.weightKg ?? 0) * (x.reps ?? 0), 0);
  const totals = `${count} ${count === 1 ? "set" : "sets"} · ${fmtVolume(volKg, view.units.weight)} · ${fmtDuration(past ? minutes * 60_000 : view.workMs)}`;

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
  const choosePhoto = () => {
    if (Platform.OS !== "ios") { addPhoto(false); return; }
    ActionSheetIOS.showActionSheetWithOptions({ options: ["Take photo", "Choose from library", "Cancel"], cancelButtonIndex: 2 }, (i) => { if (i < 2) addPhoto(i === 0); });
  };
  const removePhoto = (id: Id) => confirmDestructive({ title: "Delete this photo?", action: "Delete photo", onConfirm: () => { try { call("media.deleteSession", { id }); } catch (e) { setError(errText(e)); } } });

  const finished = useRef(false);
  const save = () => {
    setBusy(true); setError(null);
    try {
      // worked out before anything is saved; trying again after the routine failed does not finish the workout twice
      const input = s.routineId && updateStructure && detail && changes.length ? structureInput(view.blocks, detail) : null;
      if (!finished.current) call("session.finish", { sessionId: s.id, input: { title: title.trim() || null, notes: notes.trim() || null, updateRoutineValues: s.routineId ? update : false, ...finishEnd(past, s.startedAt, minutes, Date.now()) } });
      finished.current = true;
      if (s.routineId && input) call("routine.update", { routineId: s.routineId, input });
      onSaved(s.id);
    } catch (e) {
      if (!past && (e as Partial<EngineError> | null)?.code === "END_REQUIRED") { setAsked(true); setError("Set how long this workout took, then save."); }
      else setError(finished.current ? `The workout is saved, but the routine was not changed. ${errText(e)}` : errText(e));
    } finally { setBusy(false); }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Finish workout" scroll
      footer={
        <View style={{ gap: 8 }}>
          {error ? <Text variant="label" tone="danger" accessibilityLiveRegion="polite">{error}</Text> : null}
          <Button testID="finish-confirm" label="Save workout" full loading={busy} onPress={save} />
        </View>
      }>
      <View testID="finish-summary" accessible accessibilityLabel={totals}>
        <Text variant="num">{totals}</Text>
      </View>
      {/* Asked first: on a small phone it was below the fold, and Save was pressed without seeing it. */}
      {s.routineId ? (
        <NavGroup title="Next time">
          <Switch2 testID="finish-update-routine" label="Use today's weights" value={update} onChange={setUpdate} />
          {changes.length ? (
            <View testID="finish-template-changes">
              <View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 4 }}>
                {changes.map((x) => <Text key={x} variant="label" weight="regular" tone="secondary">• {x}</Text>)}
              </View>
              <Switch2 testID="finish-update-structure" label="Keep these changes in the routine" value={updateStructure} onChange={setUpdateStructure} />
            </View>
          ) : null}
        </NavGroup>
      ) : null}
      <TextField testID="finish-title" label="Title" value={title} onChangeText={setTitle} placeholder="Workout" returnKeyType="done" />
      <Started startedAt={s.startedAt} past={past} onShift={shiftStart} />
      {past ? <Stepper testID="finish-duration" label="How long?" value={`${minutes} min`} onMinus={() => setMinutes((m) => Math.max(5, m - 5))} onPlus={() => setMinutes((m) => Math.min(600, m + 5))} /> : null}
      <TextField testID="finish-notes" label="Workout note" value={notes} onChangeText={setNotes} placeholder="How did it go?" multiline style={{ minHeight: 72, textAlignVertical: "top" }} />
      <View style={{ gap: 8 }}>
        <Text variant="label" tone="secondary">Photos ({view.media.length}/{MAX_PHOTOS})</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {view.media.map((m) => {
            let uri: string | null = null;
            try { uri = call("media.url", { path: m.path }); } catch { uri = null; }
            return (
              <View key={m.id} style={{ width: 88, height: 88, borderRadius: radius.md, overflow: "hidden", backgroundColor: c.subtle }}>
                {uri ? <Image source={{ uri }} style={{ width: 88, height: 88 }} accessibilityIgnoresInvertColors /> : null}
                <Pressable accessibilityRole="button" accessibilityLabel="Delete photo" onPress={() => removePhoto(m.id)} style={{ position: "absolute", top: 0, right: 0, width: hit, height: hit, alignItems: "flex-end", padding: 8 }}>
                  <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: c.scrim, alignItems: "center", justifyContent: "center" }}><X size={16} color="#fff" weight="bold" /></View>
                </Pressable>
              </View>
            );
          })}
        </View>
        {view.media.length < MAX_PHOTOS ? <Button testID="finish-add-photo" label="Add photo" kind="ghost" onPress={choosePhoto} /> : null}
      </View>
    </Sheet>
  );
}
