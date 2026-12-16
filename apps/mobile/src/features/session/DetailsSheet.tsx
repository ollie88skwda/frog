import { useEffect, useState } from "react";
import { ScrollView, Switch, View } from "react-native";
import { Pause, Play } from "phosphor-react-native";
import { useCall, type ConditionDef, type Json, type SessionView } from "../../engine";
import { useTheme } from "../../theme";
import { Sheet, Text, TextField, useToast } from "../../ui";
import { errMsg, Label, Row, ValueRow } from "./sheetParts";

const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

export function DetailsSheet({ visible, view, paused, onTogglePause, onClose }: { visible: boolean; view: SessionView; paused: boolean; onTogglePause: () => void; onClose: () => void }) {
  const { c } = useTheme();
  const call = useCall();
  const toast = useToast();
  const s = view.session;
  const [notes, setNotes] = useState(s.notes ?? "");
  const [texts, setTexts] = useState<Record<string, string>>({});
  useEffect(() => { if (visible) setNotes(s.notes ?? ""); }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  const upd = (patch: Parameters<typeof call<"session.update">>[1]["patch"]) => { try { call("session.update", { sessionId: s.id, patch }); } catch (e) { toast(errMsg(e)); } };
  const shift = (min: number) => upd({ startedAt: Math.min(s.startedAt + min * 60_000, Date.now()) });
  const cond = (id: string, v: Json) => upd({ conditionValues: { ...(s.conditionValues ?? {}), [id]: v } });

  const condRow = (d: ConditionDef) => {
    const v = (s.conditionValues ?? {})[d.metricId];
    const label = d.unit ? `${d.name} (${d.unit})` : d.name;
    if (d.type === "checkbox") return (
      <View key={d.metricId} style={{ minHeight: 52, paddingHorizontal: 14, borderRadius: 12, flexDirection: "row", alignItems: "center", backgroundColor: c.subtle }}>
        <Text style={{ flex: 1 }}>{d.name}</Text>
        <Switch accessibilityLabel={d.name} value={v === true} onValueChange={(x) => cond(d.metricId, x)} trackColor={{ true: c.accent, false: c.field }} />
      </View>
    );
    if (d.type === "text") return <TextField key={d.metricId} label={d.name} value={texts[d.metricId] ?? (typeof v === "string" ? v : "")} onChangeText={(t) => setTexts({ ...texts, [d.metricId]: t })} onEndEditing={() => cond(d.metricId, texts[d.metricId] ?? "")} />;
    const n = typeof v === "number" ? v : 0;
    return <ValueRow key={d.metricId} label={label} value={typeof v === "number" ? String(v) : "–"} onMinus={() => cond(d.metricId, Math.max(0, n - 1))} onPlus={() => cond(d.metricId, n + 1)} />;
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Workout details">
      <ScrollView testID="session-details" keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={{ gap: 12 }}>
          <Row testID="details-pause" icon={paused ? Play : Pause} label={paused ? "Resume" : "Pause"} onPress={onTogglePause} />
          <ValueRow testID="details-start" label="Started" value={clock(s.startedAt)} onMinus={() => shift(-5)} onPlus={() => shift(5)} />
          {view.conditions.length ? <View style={{ gap: 8 }}><Label>CONDITIONS</Label>{view.conditions.map(condRow)}</View> : null}
          <TextField testID="details-note" label="SESSION NOTE" value={notes} onChangeText={setNotes} multiline onBlur={() => { if ((notes.trim() || null) !== (s.notes ?? null)) upd({ notes: notes.trim() || null }); }} />
        </View>
      </ScrollView>
    </Sheet>
  );
}
