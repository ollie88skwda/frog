import { useEffect, useState } from "react";
import { View } from "react-native";
import { Pause, Play } from "phosphor-react-native";
import { useCall, type ConditionDef, type Json, type SessionView } from "../../engine";
import { Sheet, TextField, useToast, MenuRow, Stepper, NavGroup, Switch2 } from "../../ui";
import { conditionStep } from "./logic";
import { errMsg, Label } from "./sheetParts";
import { Started } from "./Started";

export function DetailsSheet({ visible, view, paused, onTogglePause, onClose }: { visible: boolean; view: SessionView; paused: boolean; onTogglePause: () => void; onClose: () => void }) {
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
      <NavGroup key={d.metricId}><Switch2 label={d.name} value={v === true} onChange={(x) => cond(d.metricId, x)} /></NavGroup>
    );
    if (d.type === "text") return <TextField key={d.metricId} label={d.name} value={texts[d.metricId] ?? (typeof v === "string" ? v : "")} onChangeText={(t) => setTexts({ ...texts, [d.metricId]: t })} onEndEditing={() => cond(d.metricId, texts[d.metricId] ?? "")} />;
    const { step, min, max, start } = conditionStep(d);
    const nudge = (dir: number) => cond(d.metricId, Math.min(max, Math.max(min, (typeof v === "number" ? v : start) + dir * step)));
    return <Stepper key={d.metricId} label={label} value={typeof v === "number" ? String(v) : "–"} onMinus={() => nudge(-1)} onPlus={() => nudge(1)} />;
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Workout details" scroll>
      <View testID="session-details" style={{ gap: 12 }}>
        {view.finishNeedsEndedAt ? null : <MenuRow testID="details-pause" icon={paused ? Play : Pause} label={paused ? "Resume" : "Pause"} onPress={onTogglePause} />}
        <Started startedAt={s.startedAt} past={view.finishNeedsEndedAt === true} onShift={shift} />
        {view.conditions.length ? <View style={{ gap: 8 }}><Label>Conditions</Label>{view.conditions.map(condRow)}</View> : null}
        <TextField testID="details-note" label="Workout note" value={notes} onChangeText={setNotes} multiline onBlur={() => { if ((notes.trim() || null) !== (s.notes ?? null)) upd({ notes: notes.trim() || null }); }} />
      </View>
    </Sheet>
  );
}
