"use no memo";
import { useEffect, useState } from "react";
import { ScrollView, View } from "react-native";
import { useCall, useEngine, type Id, type Machine } from "../../engine";
import { Button, Chip, Sheet, Text, TextField } from "../../ui";
import { MenuRow, useAttempt } from "../plan/parts";

const KIND: Record<string, string> = { smith: "Smith machine", "multi-station": "Multi-station", "assisted-pullup": "Assisted pull-up", "torso-rotation": "Torso rotation" };
/** The catalogue stores codes ("leg-press"): show the name. */
const kindName = (k: string) => KIND[k] ?? k.replace(/-/g, " ").replace(/^\w/, (x) => x.toUpperCase());

/** Attach a machine to an exercise (M11 machine rows): pick one of yours, or create from the catalog / by name. */
export function MachineAttachSheet({ visible, title, currentId, onClose, onAttach }: {
  visible: boolean; title: string; currentId: Id | null; onClose: () => void; onAttach: (m: Machine | null) => void;
}) {
  const call = useCall();
  const attempt = useAttempt();
  const machines = useEngine("machine.list", {}).data ?? [];
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string | null>(null);
  useEffect(() => { if (!visible) { setQ(""); setCat(null); } }, [visible]);
  const cats = useEngine("machine.catalogCategories", {}).data ?? [];
  const catalog = useEngine("machine.catalogSearch", { query: q, category: cat, limit: 12 }).data ?? [];
  const mine = machines.filter((m) => !q.trim() || `${m.brand ?? ""} ${m.name}`.toLowerCase().includes(q.trim().toLowerCase()));
  const create = (name: string, brand: string | null, catalogKey: string | null) => {
    const m = attempt(() => call("machine.create", { input: { name, brand, catalogKey } }), "Couldn't add machine.");
    if (m) onAttach(m);
  };
  return (
    <Sheet visible={visible} onClose={onClose} title={title}>
      <TextField testID="machine-search" label="Search or name a machine" value={q} onChangeText={setQ} autoCorrect={false} />
      <ScrollView style={{ maxHeight: 420 }} keyboardShouldPersistTaps="handled">
        {currentId ? <MenuRow testID="machine-remove" label="Remove machine" danger onPress={() => onAttach(null)} /> : null}
        {mine.length ? <Text variant="label" tone="secondary" weight="semibold" style={{ marginTop: 8 }}>Your machines</Text> : null}
        {mine.map((m) => <MenuRow key={m.id} testID={`machine-row-${m.id}`} label={m.name} sub={m.brand ?? undefined} selected={m.id === currentId} onPress={() => onAttach(m)} />)}
        <Text variant="label" tone="secondary" weight="semibold" style={{ marginTop: 8 }}>Catalog</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 4 }}>
          {cats.map((k) => <Chip key={k} label={kindName(k)} selected={cat === k} onPress={() => setCat(cat === k ? null : k)} />)}
        </ScrollView>
        {catalog.map((e) => <MenuRow key={e.id} testID={`machine-catalog-${e.id}`} label={e.model} sub={`${e.brand} · ${kindName(e.category)}`} onPress={() => create(e.model, e.brand, e.id)} />)}
      </ScrollView>
      <View>{q.trim() ? <Button testID="machine-create" label={`Add "${q.trim()}"`} kind="fern" onPress={() => create(q.trim(), null, null)} /> : null}</View>
    </Sheet>
  );
}
