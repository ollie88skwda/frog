"use no memo";
import { useState } from "react";
import { View } from "react-native";
import { useCall, useEngine, type Metric } from "../../engine";
import { Button, Chip, Dialog, Sheet, Text, TextField } from "../../ui";
import { Page } from "../plan/Page";
import { Block, MenuRow, Switch2, useAttempt } from "../plan/parts";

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
  const [del, setDel] = useState<Metric | null>(null);
  const isOn = (m: Metric) => tracked.find((t) => t.metricId === m.id)?.tracked ?? false;
  const create = () => {
    if (!adding) return;
    const scope = adding;
    const m = attempt(() => call("metric.create", { input: { name: name.trim(), type, scope, unit: unit.trim() || null } }), "Couldn't add.");
    if (m && scope === "session") attempt(() => call("condition.setTracked", { metricId: m.id, tracked: true }));
    setAdding(null); setName(""); setUnit(""); setType("number");
  };
  return (
    <Page testID="metrics-screen" title="What you track">
      <Text variant="heading">Conditions</Text>
      <Text tone="secondary">Pick what you log before a workout, like sleep or stress.</Text>
      <Block>
        {conditions.length === 0 ? <Text tone="secondary">None yet.</Text> : conditions.map((m, i) => (
          <Switch2 key={m.id} first={i === 0} testID={`condition-${m.id}`} label={m.name} sub={m.unit ?? undefined} value={isOn(m)} onChange={(v) => attempt(() => call("condition.setTracked", { metricId: m.id, tracked: v }))} />
        ))}
        <Button testID="condition-add" label="Add condition" kind="ghost" onPress={() => setAdding("session")} />
      </Block>
      <Text variant="heading">Set metrics</Text>
      <Text tone="secondary">Extra things to record on each set, like grip or tempo.</Text>
      <Block>
        {setMetrics.length === 0 ? <Text tone="secondary">None yet.</Text> : setMetrics.map((m) => (
          <MenuRow key={m.id} testID={`metric-${m.id}`} label={m.name} sub={[TYPES.find((t) => t.v === m.type)?.l, m.unit].filter(Boolean).join(" · ")} onPress={() => setDel(m)} />
        ))}
        <Button testID="metric-add" label="Add set metric" kind="ghost" onPress={() => setAdding("set")} />
      </Block>
      <Sheet visible={!!adding} onClose={() => setAdding(null)} title={adding === "set" ? "New set metric" : "New condition"}>
        <View testID="metric-form" style={{ gap: 12 }}>
          <TextField testID="metric-name" label="Name" value={name} onChangeText={setName} autoFocus />
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>{TYPES.map((t) => <Chip key={t.v} label={t.l} selected={type === t.v} onPress={() => setType(t.v)} />)}</View>
          <TextField label="Unit (optional)" value={unit} onChangeText={setUnit} />
          <Button testID="metric-create" label="Add" kind="fern" full disabled={!name.trim()} onPress={create} />
        </View>
      </Sheet>
      <Dialog visible={!!del} onClose={() => setDel(null)} title={`Delete "${del?.name ?? ""}"?`} body="Logged values stay in your history." confirm="Delete" danger onConfirm={() => { const id = del?.id; if (id) attempt(() => call("metric.delete", { id })); }} />
    </Page>
  );
}
