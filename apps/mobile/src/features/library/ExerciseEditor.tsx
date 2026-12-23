"use no memo";
import { useRouter } from "expo-router";
import { CaretDown, CaretUp, X } from "phosphor-react-native";
import { useState } from "react";
import { View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { Image } from "expo-image";
import { useCall, useEngine, useEngineInstance, type MuscleTarget, type NewExerciseInput } from "../../engine";
import { Button, Chip, IconButton, MenuRow, NavGroup, NavItem, Page, Segmented, Sheet, Text, TextField, useToast, useUnsavedGuard } from "../../ui";
import { useEffect } from "react";
import { Block, NumField, useAttempt } from "../plan/parts";
import { MachineAttachSheet } from "../machines/MachineAttach";
import { useMediaUrl } from "../media/useMediaUrl";
import { useTheme } from "../../theme";
import { created } from "./created";
import { askBeforeSplit } from "./sides";
import { EQUIPMENT, EXERCISE_TYPES, MUSCLES, muscleLabel } from "./taxonomy";
import { num } from "../plan/format";

/**
 * Create / edit a custom exercise. M6: created locally (works offline) as a PRIVATE row (ownerId = me);
 * publishing later is online-only via exercise.publish and is not offered here.
 */
export function ExerciseEditorScreen({ id, presetName, returnTo }: { id: string | null; presetName?: string; /** "routine": go back there with the new exercise */ returnTo?: string }) {
  const { c } = useTheme();
  const router = useRouter();
  const call = useCall();
  const toast = useToast();
  const attempt = useAttempt();
  const existing = useEngine("exercise.get", { id: id ?? "" }).data ?? null;
  const [name, setName] = useState(presetName ?? "");
  const [type, setType] = useState("weight_reps");
  const [equipment, setEquipment] = useState<string | null>("barbell");
  const [primary, setPrimary] = useState<string[]>([]);
  const [secondary, setSecondary] = useState<string[]>([]);
  const [unilateral, setUnilateral] = useState(false);
  const [repsMin, setRepsMin] = useState("");
  const [repsMax, setRepsMax] = useState("");
  const [rest, setRest] = useState("");
  const [notes, setNotes] = useState("");
  const [aliases, setAliases] = useState("");
  const [instructions, setInstructions] = useState("");
  const [machineId, setMachineId] = useState<string | null>(null);
  const [machineSheet, setMachineSheet] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const eng = useEngineInstance();
  const [pending, setPending] = useState<{ uri: string; kind: "image" | "video" } | null>(null);
  const [clearMedia, setClearMedia] = useState(false);
  const [mediaErr, setMediaErr] = useState<string | null>(null);
  const [advanced, setAdvanced] = useState(false);
  const [more, setMore] = useState(false);
  const [muscles, setMuscles] = useState<"primary" | "secondary" | null>(null);
  const [tiers, setTiers] = useState<Record<string, "S" | "A" | "B" | "C" | null>>({});
  const savedUrl = useMediaUrl(existing?.mediaPath);
  const machines = useEngine("machine.list", {}).data ?? [];
  const [seeded, setSeeded] = useState(!id);
  useEffect(() => {
    if (!id || seeded || !existing) return;
    setSeeded(true);
    setName(existing.name); setType(existing.exerciseType); setEquipment(existing.equipment);
    setPrimary(existing.muscleTargets?.filter((m) => m.role === "primary").map((m) => m.muscle) ?? []);
    setSecondary(existing.muscleTargets?.filter((m) => m.role === "secondary").map((m) => m.muscle) ?? []);
    setUnilateral(existing.laterality === "unilateral");
    setRepsMin(existing.defaultRepsMin != null ? String(existing.defaultRepsMin) : ""); setRepsMax(existing.defaultRepsMax != null ? String(existing.defaultRepsMax) : "");
    setRest(existing.defaultRestSec != null ? String(existing.defaultRestSec) : ""); setNotes(existing.notes ?? ""); setAliases(existing.aliases?.join(", ") ?? "");
    setTiers(Object.fromEntries((existing.muscleTargets ?? []).map((m) => [m.muscle, m.tier ?? null])));
    setInstructions(existing.instructions?.join("\n") ?? ""); setMachineId(existing.machineId);
  }, [existing]); // eslint-disable-line react-hooks/exhaustive-deps

  const form = JSON.stringify([name, type, equipment, primary, secondary, unilateral, repsMin, repsMax, rest, notes, aliases, instructions, machineId, tiers, pending?.uri ?? null, clearMedia]);
  const [clean, setClean] = useState<string | null>(null);
  if (seeded && clean == null) setClean(form);
  const guard = useUnsavedGuard(clean != null && form !== clean);

  const toggle = (list: string[], set: (l: string[]) => void, other: string[], setOther: (l: string[]) => void, k: string) => {
    set(list.includes(k) ? list.filter((x) => x !== k) : [...list, k]);
    if (other.includes(k)) setOther(other.filter((x) => x !== k));
  };
  const pickMedia = async () => {
    setMediaErr(null);
    try {
      const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images", "videos"], quality: 0.8, allowsMultipleSelection: false });
      if (r.canceled || !r.assets[0]) return;
      const a = r.assets[0];
      if ((a.fileSize ?? 0) > 50 * 1024 * 1024) { setMediaErr(`That file is ${Math.round((a.fileSize ?? 0) / 1048576)} MB. The limit is 50 MB. Trim it and try again.`); return; }
      setPending({ uri: a.uri, kind: a.type === "video" ? "video" : "image" }); setClearMedia(false);
    } catch { setMediaErr("Couldn't read that file. Pick a photo or a video clip."); }
  };
  /** Asks here, not on Save, so Cancel leaves "Both together" showing. */
  const pickSides = (v: string) => {
    const one = v === "one";
    if (one === unilateral) return;
    if (id && one) askBeforeSplit(call, id, "unilateral", () => setUnilateral(true), true);
    else setUnilateral(one);
  };
  const save = async () => {
    if (!name.trim()) { setErr("Name is required."); return; }
    const prior = new Map((existing?.muscleTargets ?? []).map((m) => [m.muscle, m]));
    const mk = (muscle: string, role: "primary" | "secondary"): MuscleTarget => ({ ...(prior.get(muscle)?.weight != null ? { weight: prior.get(muscle)!.weight } : {}), muscle, role, tier: tiers[muscle] ?? null });
    const muscleTargets: MuscleTarget[] = [...primary.map((m) => mk(m, "primary")), ...secondary.map((m) => mk(m, "secondary"))];
    const input: NewExerciseInput = {
      name: name.trim(), exerciseType: type, equipment, muscleTargets: muscleTargets.length ? muscleTargets : null, laterality: unilateral ? "unilateral" : "bilateral",
      defaultRepsMin: num(repsMin), defaultRepsMax: num(repsMax), defaultRestSec: num(rest), notes: notes.trim() || null, machineId,
      aliases: aliases.split(",").map((s) => s.trim()).filter(Boolean).length ? aliases.split(",").map((s) => s.trim()).filter(Boolean) : null,
      instructions: instructions.split("\n").map((s) => s.trim()).filter(Boolean).length ? instructions.split("\n").map((s) => s.trim()).filter(Boolean) : null,
    };
    setErr(null);
    const r = attempt(() => (id ? (call("exercise.update", { id, patch: input }), id) : call("exercise.create", { input }).id), "Couldn't save the exercise.");
    if (!r) { setErr("Couldn't save. Your changes are still here."); return; }
    try {
      if (clearMedia && id && !pending) call("media.clear", { target: "exercise", id });
      if (pending) await eng.callAsync("media.put", { target: "exercise", id: r, fileUri: pending.uri, kind: pending.kind });
    } catch { toast("Saved, but the demo upload failed. Edit the exercise to try again."); }
    toast(id ? "Saved" : "Exercise added");
    guard.allow();
    if (!id && returnTo === "routine") { router.back(); created(r); }
    else if (id) router.back(); else router.replace(`/exercises/${r}`);
  };
  const m = machines.find((x) => x.id === machineId);
  return (
    <Page fallback="/plan" testID="screen-exercise-editor" title={id ? "Edit exercise" : "New exercise"}
      footer={<Button testID="exercise-save" label={id ? "Save" : "Add exercise"} kind="fern" full onPress={save} />}>
      <TextField testID="exercise-name" label="Name" value={name} onChangeText={setName} autoFocus={!id} returnKeyType="done" error={err ?? undefined} />
      <Text variant="label" tone="secondary" weight="semibold">Equipment</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{EQUIPMENT.map((t) => <Chip key={t.key} label={t.label} selected={equipment === t.key} onPress={() => setEquipment(equipment === t.key ? null : t.key)} />)}</View>
      <NavGroup>
        <NavItem testID="exercise-muscles-primary" title="Main muscles" sub={primary.map(muscleLabel).join(", ") || "None yet"} onPress={() => setMuscles("primary")} />
        <NavItem testID="exercise-muscles-secondary" title="Also works" sub={secondary.map(muscleLabel).join(", ") || "None yet"} onPress={() => setMuscles("secondary")} />
      </NavGroup>
      <Text variant="label" tone="secondary" weight="semibold">Type</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{EXERCISE_TYPES.map((t) => <Chip key={t.key} label={t.label} selected={type === t.key} onPress={() => setType(t.key)} />)}</View>
      <Block>
        <Text variant="bodyStrong">Defaults</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          <NumField testID="exercise-reps-min" label="Reps from" value={repsMin} onChange={setRepsMin} keyboard="number-pad" />
          <NumField testID="exercise-reps-max" label="Reps to" value={repsMax} onChange={setRepsMax} keyboard="number-pad" />
          <NumField testID="exercise-rest" label="Rest (sec)" value={rest} onChange={setRest} keyboard="number-pad" />
        </View>
        <Text variant="label" tone="secondary">Sides</Text>
        <Segmented prefix="exercise-sides" value={unilateral ? "one" : "both"} onChange={pickSides} options={[{ value: "both", label: "Both together" }, { value: "one", label: "One side at a time" }]} />
      </Block>
      <Button testID="exercise-more-fields" label={more ? "Less" : "More: photo, machine, notes"} kind="ghost" icon={more ? <CaretUp size={18} color={c.text} /> : <CaretDown size={18} color={c.text} />} onPress={() => setMore((m) => !m)} />
      {more ? <>
      <Block>
        <Text variant="bodyStrong">Demo photo or video</Text>
        {pending ? <Text testID="exercise-media-pending" tone="secondary">{pending.kind === "video" ? "Video" : "Photo"} ready. It uploads when you save.</Text>
          : !clearMedia && existing?.mediaPath && savedUrl ? <Image testID="exercise-editor-media" source={{ uri: savedUrl }} accessibilityLabel="Current demo" style={{ width: "100%", aspectRatio: 16 / 9, borderRadius: 12 }} contentFit="cover" />
          : <Text tone="secondary">Optional. Shows on the exercise page.</Text>}
        {mediaErr ? <Text testID="exercise-media-error" tone="danger">{mediaErr}</Text> : null}
        <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
          <Button testID="exercise-media-pick" label={pending || existing?.mediaPath ? "Replace" : "Add photo or video"} kind="ghost" onPress={pickMedia} />
          {pending || (!clearMedia && existing?.mediaPath) ? <Button testID="exercise-media-remove" label="Remove" kind="ghost" onPress={() => { setPending(null); setClearMedia(true); }} /> : null}
        </View>
        <Text variant="label" tone="secondary">Videos up to 50 MB. Uploading needs a connection.</Text>
      </Block>
      <Block>
        <Text variant="bodyStrong">Machine</Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text style={{ flex: 1 }} tone={m ? "primary" : "secondary"}>{m ? [m.brand, m.name].filter(Boolean).join(" · ") : "None"}</Text>
          {m ? <IconButton icon={X} label="Remove machine" onPress={() => setMachineId(null)} /> : null}
        </View>
        <Button testID="exercise-machine-attach" label={m ? "Change machine" : "Attach machine"} kind="ghost" onPress={() => setMachineSheet(true)} />
      </Block>
      <TextField testID="exercise-aliases" label="Other names (comma separated)" value={aliases} onChangeText={setAliases} autoCapitalize="none" />
      <TextField testID="exercise-instructions" label="How to (one step per line)" value={instructions} onChangeText={setInstructions} multiline style={{ minHeight: 96, textAlignVertical: "top" }} />
      <TextField testID="exercise-notes" label="Notes" value={notes} onChangeText={setNotes} multiline style={{ minHeight: 72, textAlignVertical: "top" }} />
      {id && primary.length + secondary.length > 0 ? (
        <Block>
          <Button testID="exercise-advanced-toggle" label="Quality per muscle" kind="ghost" icon={advanced ? <CaretUp size={18} color={c.text} /> : <CaretDown size={18} color={c.text} />} onPress={() => setAdvanced((a) => !a)} />
          {advanced ? [...primary, ...secondary].map((mu) => (
            <View key={mu} style={{ gap: 4 }}>
              <Text variant="label" tone="secondary">{muscleLabel(mu)}</Text>
              <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                <Chip label="Unset" selected={!tiers[mu]} onPress={() => setTiers((t) => ({ ...t, [mu]: null }))} />
                {(["S", "A", "B", "C"] as const).map((t) => <Chip key={t} label={t} selected={tiers[mu] === t} onPress={() => setTiers((x) => ({ ...x, [mu]: t }))} />)}
              </View>
            </View>
          )) : null}
        </Block>
      ) : null}
      </> : null}
      {!id ? <Text variant="label" tone="secondary" testID="exercise-editor-not-shared">Only you can see it.</Text> : null}
      <Sheet scroll visible={!!muscles} onClose={() => setMuscles(null)} title={muscles === "secondary" ? "Also works" : "Main muscles"}>
        <NavGroup>
          {MUSCLES.map((t) => {
            const main = muscles !== "secondary";
            return <MenuRow key={t.key} testID={`muscle-${t.key}`} label={t.label} selected={(main ? primary : secondary).includes(t.key)}
              onPress={() => (main ? toggle(primary, setPrimary, secondary, setSecondary, t.key) : toggle(secondary, setSecondary, primary, setPrimary, t.key))} />;
          })}
        </NavGroup>
      </Sheet>
      <MachineAttachSheet visible={machineSheet} title="Attach a machine" currentId={machineId} onClose={() => setMachineSheet(false)} onAttach={(mm) => { setMachineId(mm?.id ?? null); setMachineSheet(false); }} />
    </Page>
  );
}
