"use no memo";
import { useRouter } from "expo-router";
import { X } from "phosphor-react-native";
import { useState } from "react";
import { View } from "react-native";
import { useCall, useEngine, type MuscleTarget, type NewExerciseInput } from "../../engine";
import { Button, Chip, IconButton, Text, TextField, useToast } from "../../ui";
import { useEffect } from "react";
import { Page } from "../plan/Page";
import { Block, NumField, useAttempt } from "../plan/parts";
import { MachineAttachSheet } from "../machines/MachineAttach";
import { EQUIPMENT, EXERCISE_TYPES, MUSCLES } from "./taxonomy";
import { num } from "../plan/format";

/**
 * Create / edit a custom exercise. M6: created locally (works offline) as a PRIVATE row (ownerId = me);
 * publishing later is online-only via exercise.publish and is not offered here.
 */
export function ExerciseEditorScreen({ id, presetName }: { id: string | null; presetName?: string }) {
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
    setInstructions(existing.instructions?.join("\n") ?? ""); setMachineId(existing.machineId);
  }, [existing]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (list: string[], set: (l: string[]) => void, other: string[], setOther: (l: string[]) => void, k: string) => {
    set(list.includes(k) ? list.filter((x) => x !== k) : [...list, k]);
    if (other.includes(k)) setOther(other.filter((x) => x !== k));
  };
  const save = () => {
    if (!name.trim()) { setErr("Name is required."); return; }
    const muscleTargets: MuscleTarget[] = [...primary.map((muscle) => ({ muscle, role: "primary" as const })), ...secondary.map((muscle) => ({ muscle, role: "secondary" as const }))];
    const input: NewExerciseInput = {
      name: name.trim(), exerciseType: type, equipment, muscleTargets: muscleTargets.length ? muscleTargets : null, laterality: unilateral ? "unilateral" : "bilateral",
      defaultRepsMin: num(repsMin), defaultRepsMax: num(repsMax), defaultRestSec: num(rest), notes: notes.trim() || null, machineId,
      aliases: aliases.split(",").map((s) => s.trim()).filter(Boolean).length ? aliases.split(",").map((s) => s.trim()).filter(Boolean) : null,
      instructions: instructions.split("\n").map((s) => s.trim()).filter(Boolean).length ? instructions.split("\n").map((s) => s.trim()).filter(Boolean) : null,
    };
    setErr(null);
    const r = attempt(() => (id ? (call("exercise.update", { id, patch: input }), id) : call("exercise.create", { input }).id), "Couldn't save the exercise.");
    if (!r) { setErr("Couldn't save. Your changes are still here."); return; }
    toast(id ? "Saved" : "Exercise created (private to you)");
    if (id) router.back(); else router.replace(`/exercises/${r}`);
  };
  const m = machines.find((x) => x.id === machineId);
  return (
    <Page testID="screen-exercise-editor" title={id ? "Edit exercise" : "New exercise"}
      footer={<Button testID="exercise-save" label={id ? "Save" : "Add exercise"} kind="ink" full onPress={save} />}>
      <TextField testID="exercise-name" label="Name" value={name} onChangeText={setName} autoFocus={!id} returnKeyType="done" error={err ?? undefined} />
      <Text variant="label" tone="secondary" weight="semibold">Type</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{EXERCISE_TYPES.map((t) => <Chip key={t.key} label={t.label} selected={type === t.key} onPress={() => setType(t.key)} />)}</View>
      <Text variant="label" tone="secondary" weight="semibold">Equipment</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{EQUIPMENT.map((t) => <Chip key={t.key} label={t.label} selected={equipment === t.key} onPress={() => setEquipment(equipment === t.key ? null : t.key)} />)}</View>
      <Text variant="label" tone="secondary" weight="semibold">Main muscles</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{MUSCLES.map((t) => <Chip key={t.key} label={t.label} selected={primary.includes(t.key)} onPress={() => toggle(primary, setPrimary, secondary, setSecondary, t.key)} />)}</View>
      <Text variant="label" tone="secondary" weight="semibold">Also works</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{MUSCLES.map((t) => <Chip key={t.key} label={t.label} selected={secondary.includes(t.key)} onPress={() => toggle(secondary, setSecondary, primary, setPrimary, t.key)} />)}</View>
      <Block>
        <Text variant="bodyStrong">Defaults</Text>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <NumField testID="exercise-reps-min" label="Reps min" value={repsMin} onChange={setRepsMin} keyboard="number-pad" />
          <NumField testID="exercise-reps-max" label="Reps max" value={repsMax} onChange={setRepsMax} keyboard="number-pad" />
          <NumField testID="exercise-rest" label="Rest (sec)" value={rest} onChange={setRest} keyboard="number-pad" />
        </View>
        <Chip label={unilateral ? "Unilateral by default" : "Bilateral by default"} selected={unilateral} onPress={() => setUnilateral(!unilateral)} />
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
      {!id ? <Text variant="label" tone="secondary" testID="exercise-editor-not-shared">Private to you. It works offline and syncs to your other devices. Publishing for others needs a connection and comes later.</Text> : null}
      <MachineAttachSheet visible={machineSheet} title="Attach a machine" currentId={machineId} onClose={() => setMachineSheet(false)} onAttach={(mm) => { setMachineId(mm?.id ?? null); setMachineSheet(false); }} />
    </Page>
  );
}
