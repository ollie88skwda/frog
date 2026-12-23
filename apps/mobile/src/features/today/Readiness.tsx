
import { useState } from "react";
import { Pressable, View } from "react-native";
import type { ConditionDef, Json } from "../../engine/types";
import { checkin, type ReadinessValues } from "./checkin";
import { radius, useTheme } from "../../theme";
import { InfoTip } from "../lessons/InfoTip";
import { Button, NavGroup, NavItem, Sheet, Text, TextField, Stepper, useToast } from "../../ui";

/** Step and bounds per condition: hours by 0.5, mg by 50, scales 1-10 by 1, others by 1. */
const isSleep = (d: ConditionDef) => d.unit === "h" || /sleep/i.test(d.name);
function stepOf(d: ConditionDef) {
  if (d.type === "scale") return { step: 1, min: 1, max: 10, start: 5 };
  if (isSleep(d)) return { step: 0.5, min: 0, max: 14, start: 7.5 };
  if (d.unit === "mg") return { step: 50, min: 0, max: 1000, start: 0 };
  return { step: 1, min: 0, max: 9999, start: 0 };
}

const show = (d: ConditionDef, v: Json) => typeof v === "boolean" ? (v ? "yes" : "no") : d.type === "scale" ? `${v} / 10` : `${v}${isSleep(d) ? " h" : d.unit ? ` ${d.unit}` : ""}`;

function Amount({ def, value, onChange }: { def: ConditionDef; value: number | undefined; onChange: (v: number | undefined) => void }) {
  const s = stepOf(def);
  const nudge = (d: number) => onChange(Math.min(s.max, Math.max(s.min, (value ?? s.start) + d * s.step)));
  return <Stepper testID={`readiness-${def.name.toLowerCase().replace(/\W+/g, "-")}`} label={def.name} value={value == null ? "–" : show(def, value)} onMinus={() => nudge(-1)} onPlus={() => nudge(1)} />;
}

function Check({ def, value, onChange }: { def: ConditionDef; value: boolean | undefined; onChange: (v: boolean) => void }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 52 }}>
      <Text>{def.name}</Text>
      <Pressable accessibilityRole="switch" accessibilityState={{ checked: !!value }} accessibilityLabel={def.name} onPress={() => onChange(!value)}
        style={{ minHeight: 44, minWidth: 64, borderRadius: radius.sm, alignItems: "center", justifyContent: "center", backgroundColor: value ? c.accentSelected : c.hover, paddingHorizontal: 16 }}>
        <Text variant="label" tone={value ? "accent" : "secondary"}>{value ? "Yes" : "No"}</Text>
      </Pressable>
    </View>
  );
}

/** Today's check-in: one row that opens the fields. Written onto the session at start. Optional; untouched writes nothing. */
export function Readiness({ defs, values, onChange }: { defs: ConditionDef[]; values: ReadinessValues; onChange: (v: ReadinessValues) => void }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const tracked = defs.filter((d) => d.tracked);
  if (tracked.length === 0) return null;
  const set = (id: string, v: Json | undefined) => { const n = { ...values }; if (v === undefined) delete n[id]; else n[id] = v; onChange(n); };
  // Undo brings back what was cleared, under anything typed since
  const clear = () => { const was = values; onChange({}); toast("Check-in cleared", () => onChange({ ...was, ...checkin() })); };
  const filled = tracked.filter((d) => values[d.metricId] != null).map((d) => `${d.name} ${show(d, values[d.metricId]!)}`).join(", ");
  return (
    <>
      <NavGroup><NavItem testID="today-readiness" title="Check-in" sub={filled || tracked.map((d) => d.name.replace(/ \(.*\)$/, "")).join(", ")} onPress={() => setOpen(true)} /></NavGroup>
      <Sheet scroll visible={open} onClose={() => setOpen(false)} title="Check-in" footer={<Button testID="readiness-done" full label="Done" onPress={() => setOpen(false)} />}>
        <View style={{ flexDirection: "row", alignItems: "center" }}><Text tone="secondary" style={{ flex: 1 }}>Saved with the workout you start next.</Text><InfoTip id="readiness" /></View>
        {filled ? <View style={{ alignSelf: "flex-end" }}><Button testID="readiness-clear" kind="ghost" label="Clear" onPress={clear} /></View> : null}
        {tracked.map((d) =>
          d.type === "checkbox" ? <Check key={d.metricId} def={d} value={values[d.metricId] as boolean | undefined} onChange={(v) => set(d.metricId, v)} />
          : d.type === "text" ? <TextField key={d.metricId} label={d.name} value={(values[d.metricId] as string | undefined) ?? ""} onChangeText={(t) => set(d.metricId, t === "" ? undefined : t)} />
          : <Amount key={d.metricId} def={d} value={values[d.metricId] as number | undefined} onChange={(v) => set(d.metricId, v)} />)}
      </Sheet>
    </>
  );
}
