"use no memo";
import { DotsThree } from "phosphor-react-native";
import { useState } from "react";
import { View } from "react-native";
import { useCall, useEngine, type Metric } from "../../engine";
import { Button, Chip, confirmDestructive, IconButton, MenuRow, Page, Sheet, Switch2, Text, TextField } from "../../ui";
import { Block, useAttempt } from "../plan/parts";

const TYPES: { v: Metric["type"]; l: string }[] = [{ v: "number", l: "Number" }, { v: "scale", l: "Scale" }, { v: "checkbox", l: "Yes/no" }, { v: "text", l: "Text" }];

/** One calm screen: which conditions show on Today/session, and your own per-set metrics. */
export function MetricsScreen() {
  const call = useCall();
  const attempt = useAttempt();
  const metrics = useEngine("metric.list", {}).data ?? [];
  const tracked = useEngine("condition.list", {}).data ?? [];
  const conditions = metrics.filter((m) => m.scope === "session");
  const setMetrics = metrics.filter((m) => m.scope === "set");
  const [adding, setAdding] = useState<null | Metric["scope"]>(null);
  const [name, setName] = useState("");
  const [type, setType] = useState<Metric["type"]>("number");
  const [unit, setUnit] = useState("");
  const [open, setOpen] = useState<Metric | null>(null);
  const isOn = (m: Metric) => tracked.find((t) => t.metricId === m.id)?.tracked ?? false;
  const hasUnit = type === "number" || type === "scale";
  const kindOf = (m: Metric) => [TYPES.find((t) => t.v === m.type)?.l, m.unit].filter(Boolean).join(" · ");
  const remove = (m: Metric) => confirmDestructive({
    title: `Delete "${m.name}"?`, message: "Logged values stay in your history.", action: "Delete metric",
    onConfirm: () => { setOpen(null); attempt(() => call("metric.delete", { id: m.id }), "Couldn't delete it."); },
  });
  const create = () => {
    if (!adding) return;
    const scope = adding;
    const m = attempt(() => call("metric.create", { input: { name: name.trim(), type, scope, unit: hasUnit ? unit.trim() || null : null } }), "Couldn't add.");
    if (m && scope === "session") attempt(() => call("condition.setTracked", { metricId: m.id, tracked: true }));
    setAdding(null); setName(""); setUnit(""); setType("number");
  };
  return (
    <Page fallback="/plan" testID="metrics-screen" title="What you track">
      <Text variant="heading">Conditions</Text>
      <Text tone="secondary">Pick what you log before a workout, like sleep or stress.</Text>
      <Block>
        {conditions.length === 0 ? <Text tone="secondary">None yet.</Text> : conditions.map((m, i) => (
          <View key={m.id} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Switch2 first={i === 0} testID={`condition-${m.id}`} label={m.name} sub={m.unit ?? undefined} value={isOn(m)} onChange={(v) => attempt(() => call("condition.setTracked", { metricId: m.id, tracked: v }))} />
            </View>
            {m.ownerId ? <IconButton testID={`condition-menu-${m.id}`} icon={DotsThree} label={`More options for ${m.name}`} onPress={() => setOpen(m)} /> : null}
          </View>
        ))}
        <Button testID="condition-add" label="Add condition" kind="ghost" onPress={() => setAdding("session")} />
      </Block>
      <Text variant="heading">Set metrics</Text>
      <Text tone="secondary">Extra things to record on each set, like grip or tempo.</Text>
      <Block>
        {setMetrics.length === 0 ? <Text tone="secondary">None yet.</Text> : setMetrics.map((m) => (
          <MenuRow key={m.id} testID={`metric-${m.id}`} label={m.name} sub={kindOf(m)} onPress={() => setOpen(m)} />
        ))}
        <Button testID="metric-add" label="Add set metric" kind="ghost" onPress={() => setAdding("set")} />
      </Block>
      <Sheet visible={!!adding} onClose={() => setAdding(null)} title={adding === "set" ? "New set metric" : "New condition"} footer={<Button testID="metric-create" label={adding === "set" ? "Add metric" : "Add condition"} full disabled={!name.trim()} onPress={create} />}>
        <View testID="metric-form" style={{ gap: 12 }}>
          <TextField testID="metric-name" label="Name" value={name} onChangeText={setName} autoFocus />
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>{TYPES.map((t) => <Chip key={t.v} label={t.l} selected={type === t.v} onPress={() => setType(t.v)} />)}</View>
          {hasUnit ? <TextField label="Unit (optional)" value={unit} onChangeText={setUnit} /> : null}
        </View>
      </Sheet>
      <Sheet visible={!!open} onClose={() => setOpen(null)} title={open?.name}>
        {open ? <Text tone="secondary">{kindOf(open)}</Text> : null}
        <Button testID="metric-delete" label="Delete metric" kind="danger" full onPress={() => open && remove(open)} />
      </Sheet>
    </Page>
  );
}
