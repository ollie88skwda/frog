import { useEffect, useRef, useState } from "react";
import { ScrollView, Switch, View } from "react-native";
import { Trash } from "phosphor-react-native";
import { useCall, type Json, type LoggedSet, type Metric, type SessionBlockView, type SessionView, type SetType, type WeightUnit } from "../../engine";
import { useTheme } from "../../theme";
import { Chip, Sheet, Text, TextField, useToast } from "../../ui";
import { errMsg, Label, Row, ValueRow, Wrap } from "./sheetParts";

const TYPES: { v: SetType; label: string }[] = [{ v: "normal", label: "Normal" }, { v: "warmup", label: "Warm-up" }, { v: "failure", label: "Failure" }, { v: "drop", label: "Drop" }];
const RPES = [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10];

export function SetMenuSheet({ visible, set, block, view, unit, onClose, onDeleted }: { visible: boolean; set: LoggedSet | null; block: SessionBlockView; view: SessionView; unit: WeightUnit; onClose: () => void; onDeleted: () => void }) {
  const { c } = useTheme();
  const call = useCall();
  const toast = useToast();
  void unit;
  const [mv, setMv] = useState<Record<string, Json>>({});
  const [note, setNote] = useState("");
  const [confirm, setConfirm] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [local, setLocal] = useState<Partial<LoggedSet>>({});
  useEffect(() => { if (visible && set) { setMv((set.metricValues ?? {}) as Record<string, Json>); setNote(set.note ?? ""); setConfirm(false); setLocal({}); } }, [visible, set?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  if (!set) return null;
  const cur = { ...set, ...local };

  const patch = (p: Parameters<typeof call<"set.update">>[1]["patch"]) => {
    try { call("set.update", { setId: set.id, patch: p }); setLocal((l) => ({ ...l, ...(p as Partial<LoggedSet>) })); } catch (e) { toast(errMsg(e)); }
  };
  const setMetric = (id: string, v: Json) => { const next = { ...mv, [id]: v }; setMv(next); patch({ metricValues: next }); };
  const del = () => {
    if (!confirm) { setConfirm(true); timer.current = setTimeout(() => setConfirm(false), 3000); return; }
    try { call("set.delete", { setId: set.id }); onDeleted(); onClose(); } catch (e) { toast(errMsg(e)); }
  };
  const metrics = view.setMetrics.filter((m) => !m.exerciseIds?.length || m.exerciseIds.includes(block.exercise.id));
  const metricRow = (m: Metric) => {
    const v = mv[m.id];
    if (m.type === "checkbox") return (
      <View key={m.id} style={{ minHeight: 52, paddingHorizontal: 14, borderRadius: 12, flexDirection: "row", alignItems: "center", backgroundColor: c.subtle }}>
        <Text style={{ flex: 1 }}>{m.name}</Text>
        <Switch accessibilityLabel={m.name} value={v === true} onValueChange={(x) => setMetric(m.id, x)} trackColor={{ true: c.accent, false: c.field }} />
      </View>
    );
    if (m.type === "text") return <TextField key={m.id} label={m.name} value={typeof v === "string" ? v : ""} onChangeText={(t) => setMv({ ...mv, [m.id]: t })} onEndEditing={() => patch({ metricValues: mv })} />;
    const n = typeof v === "number" ? v : 0;
    const label = m.unit ? `${m.name} (${m.unit})` : m.name;
    return <ValueRow key={m.id} label={label} value={typeof v === "number" ? String(v) : "–"} onMinus={() => setMetric(m.id, Math.max(0, n - 1))} onPlus={() => setMetric(m.id, n + 1)} />;
  };

  return (
    <Sheet visible={visible} onClose={onClose} title={`Set ${set.setNo + 1}`}>
      <ScrollView testID="session-set-menu" keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={{ gap: 12 }}>
          <Label>TYPE</Label>
          <Wrap>{TYPES.map((t) => <Chip key={t.v} label={t.label} selected={cur.setType === t.v} onPress={() => patch({ setType: t.v })} />)}</Wrap>
          <Label>SIDES</Label>
          <Wrap>
            <Chip label="Both" selected={cur.side == null} onPress={() => patch({ side: null })} />
            <Chip label="Mark as Left" selected={cur.side === "left"} onPress={() => patch({ side: "left" })} />
            <Chip label="Mark as Right" selected={cur.side === "right"} onPress={() => patch({ side: "right" })} />
          </Wrap>
          <TextField testID="set-note" label="NOTE" value={note} onChangeText={setNote} onEndEditing={() => patch({ note: note.trim() || null })} />
          <Label>RPE</Label>
          <Wrap>
            {RPES.map((r) => <Chip key={r} label={String(r)} selected={cur.rpe === r} onPress={() => patch({ rpe: cur.rpe === r ? null : r })} />)}
          </Wrap>
          {metrics.length ? <View style={{ gap: 8 }}><Label>MORE FIELDS</Label>{metrics.map(metricRow)}</View> : null}
          <Row testID="set-delete" icon={Trash} danger label={confirm ? "Delete? tap again" : "Delete set"} onPress={del} />
        </View>
      </ScrollView>
    </Sheet>
  );
}
