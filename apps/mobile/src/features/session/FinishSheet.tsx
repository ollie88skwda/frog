import { useEffect, useRef, useState } from "react";
import { Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Switch, useWindowDimensions, View } from "react-native";
import { Check, PencilSimple, X } from "phosphor-react-native";
import * as ImagePicker from "expo-image-picker";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useCall, useEngine, useEngineInstance, type EngineError, type Id, type SessionView } from "../../engine";
import { edge, gutter, hit, radius, useTheme } from "../../theme";
import { Button, IconButton, Text, TextField, useModalGate } from "../../ui";
import { structureInput, templateChanges } from "./routineDiff";
import { fmtDuration, fmtTime, fmtVolume } from "../history/format";

const MAX_PHOTOS = 3;
const errText = (e: unknown) => {
  const x = e as Partial<EngineError> | null;
  if (x && typeof x.message === "string") return x.code === "OFFLINE_ONLY" ? "Photos need a connection. Try again when you're online." : `${x.message}${x.next ? ` ${x.next}` : ""}`;
  return "Something went wrong. Try again.";
};

function Stepper({ label, onMinus, onPlus }: { label: string; onMinus: () => void; onPlus: () => void }) {
  const { c } = useTheme();
  const b = (t: string, f: () => void, name: string) => (
    <Pressable accessibilityRole="button" accessibilityLabel={name} onPress={f} style={({ pressed }) => ({ width: hit, height: hit, borderRadius: radius.md, backgroundColor: c.secondary, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.7 : 1 })}>
      <Text variant="bodyStrong" style={{ color: c.onSecondary }}>{t}</Text>
    </Pressable>
  );
  return <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>{b("−", onMinus, `${label} minus`)}{b("+", onPlus, `${label} plus`)}</View>;
}

export function FinishSheet({ visible, view, onClose, onSaved, onDiscarded }: { visible: boolean; view: SessionView; onClose: () => void; onSaved: (sessionId: Id) => void; onDiscarded: () => void }) {
  const { c } = useTheme();
  const big = useWindowDimensions().fontScale > 1.3;
  const { top, bottom } = useSafeAreaInsets();
  const gated = useModalGate(visible);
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
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (visible) { setTitle(s.title ?? ""); setNotes(s.notes ?? ""); setError(null); setConfirmDiscard(false); setEditStart(false); }
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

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
  const discard = () => {
    if (!confirmDiscard) {
      setConfirmDiscard(true);
      timer.current = setTimeout(() => setConfirmDiscard(false), 3000);
      return;
    }
    if (timer.current) clearTimeout(timer.current);
    try { call("session.delete", { sessionId: s.id }); onDiscarded(); } catch (e) { setError(errText(e)); setConfirmDiscard(false); }
  };

  const row = { minHeight: 48, flexDirection: "row" as const, alignItems: "center" as const, justifyContent: "space-between" as const, gap: 12 };

  return (
    <Modal visible={gated} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: c.scrim, paddingTop: top + 12 }}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, backgroundColor: c.bg, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: gutter, minHeight: 64 }}>
            <Text variant="title" accessibilityRole="header">Finish workout</Text>
            <IconButton icon={X} label="Close, keep training" onPress={onClose} />
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 16, gap: 16 }}>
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
                <View style={{ gap: 4 }}>
                  <View style={row}><Text variant="label" tone="secondary">5 minutes</Text><Stepper label="5 minutes" onMinus={() => shiftStart(-5)} onPlus={() => shiftStart(5)} /></View>
                  <View style={row}><Text variant="label" tone="secondary">1 hour</Text><Stepper label="1 hour" onMinus={() => shiftStart(-60)} onPlus={() => shiftStart(60)} /></View>
                </View>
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
              <View style={row}>
                <View style={{ flex: 1 }}>
                  <Text variant="bodyStrong">Start from today&apos;s weights</Text>
                  <Text variant="caption" tone="secondary">Next time this routine shows the weights and reps you did today.</Text>
                </View>
                <Switch testID="finish-update-routine" accessibilityLabel="Start from today's weights next time" value={update} onValueChange={setUpdate} trackColor={{ true: c.accent, false: c.field }} />
              </View>
            ) : null}
            {error ? <Text variant="label" tone="danger" accessibilityLiveRegion="polite">{error}</Text> : null}
          </ScrollView>
          <View style={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12 + bottom, gap: 8, backgroundColor: c.bg }}>
            <Button testID="finish-confirm" label="Save workout" full loading={busy} onPress={save} style={{ minHeight: 52 }} />
            <Pressable testID="session-discard" accessibilityRole="button" accessibilityLabel={confirmDiscard ? "Tap again to delete this workout" : "Discard workout"} onPress={discard} style={{ minHeight: 48, alignItems: "center", justifyContent: "center", borderRadius: radius.sm, backgroundColor: confirmDiscard ? c.dangerSoft : c.secondary }}>
              <Text variant="bodyStrong" tone="danger">{confirmDiscard ? "Tap again to delete this workout" : "Discard workout"}</Text>
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}
