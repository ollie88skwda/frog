"use no memo";
import { useRouter } from "expo-router";
import { DotsThree, Plus, X } from "phosphor-react-native";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { Image } from "expo-image";
import { useCall, useEngine, useEngineInstance, type MachineSetting } from "../../engine";
import { useTheme, edge, radius } from "../../theme";
import { Button, confirmDestructive, EmptyState, IconButton, ListName, MenuRow, Page, Sheet, Text, TextField, useUnsavedGuard } from "../../ui";
import { num } from "../plan/format";
import { useAttempt } from "../plan/parts";
import { useMediaUrl } from "../media/useMediaUrl";

/** Machines list: tap to edit, plus button to add by name. */
export function MachinesScreen() {
  const { c } = useTheme();
  const router = useRouter();
  const call = useCall();
  const attempt = useAttempt();
  const machines = useEngine("machine.list", {}).data ?? [];
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const sorted = [...machines].sort((a, b) => a.name.localeCompare(b.name));
  const create = () => {
    const m = attempt(() => call("machine.create", { input: { name: name.trim() } }), "Couldn't add machine.");
    setAdding(false); setName("");
    if (m) router.push(`/machines/${m.id}`);
  };
  return (
    <Page fallback="/plan" testID="machines-screen" title="Machines" right={<IconButton testID="machine-add" icon={Plus} label="Add machine" onPress={() => setAdding(true)} />}>
      {sorted.length === 0 ? <EmptyState title="No machines yet" body="Add the ones you use to keep seat settings and notes." action="Add a machine" onAction={() => setAdding(true)} /> : null}
      {sorted.map((m) => (
        <Pressable key={m.id} testID={`machine-row-${m.id}`} accessibilityRole="button" accessibilityLabel={m.name} onPress={() => router.push(`/machines/${m.id}`)}
          style={({ pressed }) => [{ minHeight: 60, justifyContent: "center", paddingHorizontal: 16, paddingVertical: 8, borderRadius: radius.lg, borderWidth: edge, borderColor: c.border, backgroundColor: c.surface }, pressed && { backgroundColor: c.hover }]}>
          <ListName>{m.name}</ListName>
          {m.brand || m.settings?.length ? <Text variant="label" tone="secondary">{[m.brand, m.settings?.length ? `${m.settings.length} setting${m.settings.length === 1 ? "" : "s"}` : null].filter(Boolean).join(" · ")}</Text> : null}
        </Pressable>
      ))}
      <Sheet visible={adding} onClose={() => setAdding(false)} title="Add machine" footer={<Button testID="machine-new-confirm" label="Add machine" full disabled={!name.trim()} onPress={create} />}>
        <TextField testID="machine-new-name" label="Name" value={name} onChangeText={setName} autoFocus returnKeyType="done" onSubmitEditing={() => name.trim() && create()} />
      </Sheet>
    </Page>
  );
}

export function MachineEditScreen({ id }: { id: string }) {
  const router = useRouter();
  const call = useCall();
  const attempt = useAttempt();
  const m = (useEngine("machine.list", {}).data ?? []).find((x) => x.id === id);
  const [name, setName] = useState("");
  const [brand, setBrand] = useState("");
  const [notes, setNotes] = useState("");
  const [settings, setSettings] = useState<{ label: string; value: string }[]>([]);
  const [seeded, setSeeded] = useState(false);
  const eng = useEngineInstance();
  const photo = useMediaUrl(m?.photoPath);
  const [busy, setBusy] = useState(false);
  const [photoErr, setPhotoErr] = useState<string | null>(null);
  const addPhoto = async () => {
    setPhotoErr(null);
    try {
      const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8, allowsMultipleSelection: false });
      if (r.canceled || !r.assets[0]) return;
      setBusy(true);
      await eng.callAsync("media.put", { target: "machine", id, fileUri: r.assets[0].uri, kind: "image" });
    } catch (e) { setPhotoErr((e as { message?: string }).message ?? "Couldn't add the photo."); }
    setBusy(false);
  };
  useEffect(() => {
    if (!m || seeded) return;
    setSeeded(true); setName(m.name); setBrand(m.brand ?? ""); setNotes(m.notes ?? "");
    setSettings((m.settings ?? []).map((s) => ({ label: s.label, value: s.value != null ? String(s.value) : "" })));
  }, [m, seeded]);
  const [menu, setMenu] = useState(false);
  const stored = m && seeded ? JSON.stringify([m.name, m.brand ?? "", m.notes ?? "", (m.settings ?? []).map((x) => ({ label: x.label, value: x.value != null ? String(x.value) : "" }))]) : null;
  const guard = useUnsavedGuard(stored != null && JSON.stringify([name, brand, notes, settings]) !== stored);
  if (!m) return <Page fallback="/plan" testID="machine-edit-screen" title="Machine"><EmptyState title="Machine not found" /></Page>;
  const save = () => {
    const st: MachineSetting[] = settings.filter((s) => s.label.trim()).map((s) => ({ label: s.label.trim(), value: num(s.value) }));
    if (attempt(() => (call("machine.update", { id, patch: { name: name.trim() || m.name, brand: brand.trim() || null, notes: notes.trim() || null, settings: st.length ? st : null } }), true), "Couldn't save.")) { guard.allow(); router.back(); }
  };
  const deletePhoto = () => confirmDestructive({
    title: "Delete this photo?", message: "The machine stays.", action: "Delete photo",
    onConfirm: () => { attempt(() => call("machine.update", { id, patch: { photoPath: null } }), "Couldn't delete the photo."); },
  });
  const remove = () => confirmDestructive({
    title: "Delete this machine?", message: "Exercises using it keep working without a machine.", action: "Delete machine",
    onConfirm: () => { if (attempt(() => (call("machine.delete", { id }), true), "Couldn't delete it.")) { guard.allow(); router.back(); } },
  });
  return (
    <Page fallback="/plan" testID="machine-edit-screen" title={m.name} footer={<Button testID="machine-save" label="Save machine" kind="fern" full onPress={save} />}
      right={<IconButton testID="machine-more" icon={DotsThree} label={`More options for ${m.name}`} onPress={() => setMenu(true)} />}>
      <View style={{ gap: 8 }}>
        {m.photoPath && photo ? <Image testID="machine-photo" source={{ uri: photo }} accessibilityLabel={`${m.name} photo`} style={{ width: "100%", aspectRatio: 4 / 3, borderRadius: 12 }} contentFit="cover" /> : m.photoPath ? <Text tone="secondary">Loading photo…</Text> : null}
        {photoErr ? <Text testID="machine-photo-error" tone="danger">{photoErr}</Text> : null}
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <Button testID="machine-photo-add" label={busy ? "Uploading…" : m.photoPath ? "Replace photo" : "Add photo"} kind="ghost" disabled={busy} onPress={addPhoto} />
          {m.photoPath ? <Button testID="machine-photo-delete" label="Delete photo" kind="ghost" onPress={deletePhoto} /> : null}
        </View>
      </View>
      <TextField testID="machine-name" label="Name" value={name} onChangeText={setName} />
      <TextField testID="machine-brand" label="Brand" value={brand} onChangeText={setBrand} />
      <Text variant="label" tone="secondary" weight="semibold">Settings (seat, pad, pin...)</Text>
      {settings.map((s, i) => (
        <View key={i} style={{ flexDirection: "row", gap: 8, alignItems: "flex-end" }}>
          <View style={{ flex: 2 }}><TextField label="Label" value={s.label} onChangeText={(t) => setSettings((l) => l.map((x, j) => (j === i ? { ...x, label: t } : x)))} /></View>
          <View style={{ flex: 1 }}><TextField label="Value" value={s.value} keyboardType="decimal-pad" onChangeText={(t) => setSettings((l) => l.map((x, j) => (j === i ? { ...x, value: t } : x)))} /></View>
          <IconButton icon={X} label="Remove setting" onPress={() => setSettings((l) => l.filter((_, j) => j !== i))} />
        </View>
      ))}
      <Button testID="machine-add-setting" label="Add setting" kind="ghost" onPress={() => setSettings((l) => [...l, { label: "", value: "" }])} />
      <TextField testID="machine-notes" label="Notes" value={notes} onChangeText={setNotes} multiline style={{ minHeight: 72, textAlignVertical: "top" }} />
      <Sheet visible={menu} onClose={() => setMenu(false)} title={m.name}>
        <MenuRow testID="machine-delete" label="Delete machine" danger onPress={() => { setMenu(false); remove(); }} />
      </Sheet>
    </Page>
  );
}
