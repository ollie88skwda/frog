"use no memo";
import { useRouter } from "expo-router";
import { ArrowDown, ArrowUp, CaretDown, CaretUp, DotsThree, Plus, Trash, X } from "phosphor-react-native";
import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useCall, useEngine, type ExerciseListItem, type Laterality, type Machine, type RoutineFolder } from "../../engine";
import { useTheme } from "../../theme";
import { Button, Chip, Dialog, IconButton, Sheet, Text, TextField, useToast } from "../../ui";
import { plainWords } from "../words";
import { fieldsOf } from "../library/taxonomy";
import { ExercisePicker } from "../library/Picker";
import { MachineAttachSheet } from "../machines/MachineAttach";
import { DEx, DSet, draftFromDetail, exFromExercise, newSet, nk, REP_PRESETS, RIR_PRESETS, suggestName, toInput } from "./draft";
import { useWeightUnit } from "./format";
import { DragList } from "./DragList";
import type { PasteLine, RoutineMeter } from "../../engine";
import { Block, MenuRow, NumField, Pill, useAttempt } from "./parts";
import { Page } from "./Page";
import { AdjustField, REPS_DELTAS, REPS_DELTAS_COMPACT, WEIGHT_DELTAS } from "./Adjust";
import { InfoTip } from "../lessons/InfoTip";

type Menu = { kind: "ex"; key: string } | { kind: "set"; key: string; set: string } | null;
type Unmatched = { id: string; name: string; sets: number; reps: number; repsMax: number | null };

export function RoutineEditScreen({ id }: { id: string | null }) {
  const { c } = useTheme();
  const router = useRouter();
  const call = useCall();
  const toast = useToast();
  const attempt = useAttempt();
  const u = useWeightUnit();
  const detail = useEngine("routine.detail", id ? { routineId: id } : { routineId: "" });
  const folders = useEngine("routine.folders", {}).data ?? [];
  const lib = useEngine("exercise.list", { filter: { limit: 2000 } }).data ?? [];
  const machines = useEngine("machine.list", {}).data ?? [];
  const exDetail = (eid: string) => call("exercise.get", { id: eid });

  const [name, setName] = useState("");
  const [folderId, setFolderId] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [exs, setExs] = useState<DEx[]>([]);
  const [ready, setReady] = useState(!id);
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState<string | null>(null);
  const [menu, setMenu] = useState<Menu>(null);
  const [picker, setPicker] = useState<null | { mode: "add" } | { mode: "swap"; key: string } | { mode: "match"; line: Unmatched }>(null);
  const [folderSheet, setFolderSheet] = useState(false);
  const [paste, setPaste] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [pasteErr, setPasteErr] = useState<string | null>(null);
  const [unmatched, setUnmatched] = useState<Unmatched[]>([]);
  const [unparsed, setUnparsed] = useState<string[]>([]);
  const [overflow, setOverflow] = useState(false);
  const [machineFor, setMachineFor] = useState<string | null>(null);
  const [confirmUnmatched, setConfirmUnmatched] = useState(false);
  const seeded = useRef(false);
  const [reorder, setReorder] = useState(false);
  const [meterOpen, setMeterOpen] = useState(false);
  const [notes, setNotes] = useState<Record<string, boolean>>({});

  const machineName = (mid: string | null) => { const m = machines.find((x) => x.id === mid); return m ? [m.brand, m.name].filter(Boolean).join(" · ") : null; };
  useEffect(() => {
    if (!id || seeded.current || !detail.data) return;
    seeded.current = true;
    const d = detail.data;
    setName(d.routine.name); setFolderId(d.routine.folderId); setNote(d.routine.description ?? "");
    setExs(draftFromDetail(d, u, (eid) => {
      const e = lib.find((x) => x.id === eid);
      const full = e ? null : exDetail(eid);
      return { type: e?.exerciseType ?? full?.exerciseType ?? "weight_reps", isCustom: e?.isCustom ?? full?.isCustom ?? false, machineId: e?.machineId ?? full?.machineId ?? null, machineName: machineName(e?.machineId ?? full?.machineId ?? null), lat: (e?.laterality ?? full?.laterality) === "unilateral" ? "unilateral" : "bilateral" };
    }));
    setReady(true);
  }, [detail.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const patchEx = (key: string, f: (e: DEx) => DEx) => setExs((l) => l.map((e) => (e.key === key ? f(e) : e)));
  const patchSet = (key: string, sk: string, p: Partial<DSet>) => patchEx(key, (e) => ({ ...e, sets: e.sets.map((s) => (s.key === sk ? { ...s, ...p } : s)) }));
  const move = (key: string, d: number) => setExs((l) => { const i = l.findIndex((e) => e.key === key), j = i + d; if (i < 0 || j < 0 || j >= l.length) return l; const n = [...l]; [n[i], n[j]] = [n[j]!, n[i]!]; return n; });

  const addFromList = (e: ExerciseListItem) => { setExs((l) => [...l, exFromExercise({ id: e.id, name: e.name, exerciseType: e.exerciseType, isCustom: e.isCustom, machineId: e.machineId, laterality: e.laterality, defaultRepsMin: 8, defaultRepsMax: 12 }, machineName(e.machineId))]); };
  const fromPick = (e: ExerciseListItem, line?: Unmatched) => {
    const full = call("exercise.get", { id: e.id });
    const dx = exFromExercise({ id: e.id, name: e.name, exerciseType: e.exerciseType, isCustom: e.isCustom, machineId: e.machineId, laterality: e.laterality, defaultRepsMin: full?.defaultRepsMin ?? 8, defaultRepsMax: full?.defaultRepsMax ?? 12 }, machineName(e.machineId), line?.sets ?? 3);
    if (line) dx.sets = dx.sets.map((s) => ({ ...s, reps: String(line.reps), repsMax: line.repsMax != null ? String(line.repsMax) : "" }));
    return dx;
  };
  const onPick = (e: ExerciseListItem) => {
    const p = picker; setPicker(null);
    if (!p) return;
    if (p.mode === "add") setExs((l) => [...l, fromPick(e)]);
    else if (p.mode === "match") {
      const twins = unmatched.filter((x) => x.name.toLowerCase() === p.line.name.toLowerCase());
      setExs((l) => [...l, ...twins.map((t) => fromPick(e, t))]);
      setUnmatched((l) => l.filter((x) => !twins.some((t) => t.id === x.id)));
    } else {
      const full = call("exercise.get", { id: e.id });
      patchEx(p.key, (old) => {
        const fresh = fromPick(e);
        return { ...fresh, key: old.key, note: old.note, restSec: old.restSec, supersetGroup: old.supersetGroup, repClass: old.repClass, sets: old.sets.map((s) => ({ ...s, from: undefined, weight: "", laterality: fresh.defaultLaterality })), isCustom: full?.isCustom ?? false };
      });
    }
  };

  const doParse = () => {
    setPasteErr(null);
    const p = attempt(() => call("routine.parse", { text: pasteText }), "Couldn't read that.");
    if (!p) return;
    if (!p.lines.length) { setPasteErr("No exercises found. Use one per line, like \"Bench press 3x8\"."); return; }
    const found: DEx[] = [], miss: Unmatched[] = [];
    for (const l of p.lines as PasteLine[]) {
      const line = { name: l.rawName, sets: l.sets > 20 ? 3 : Math.max(1, l.sets), reps: l.reps ?? 8, repsMax: l.repsMax ?? null };
      const m = l.match ? lib.find((e) => e.id === l.match!.exerciseId) : null;
      if (m) found.push(fromPick(m, { ...line, id: "" })); else miss.push({ ...line, id: nk() });
    }
    setExs((x) => [...x, ...found]);
    setUnmatched((x) => [...x, ...miss]); setUnparsed(p.unparsed); setOverflow(p.overflow > 0);
    if (!name.trim() && (p.name ?? p.lines[0]?.rawName)) setName(p.name ?? p.lines[0]!.rawName);
    setPaste(false); setPasteText("");
  };

  /** Edit an exercise field: in place when owned custom, else fork a private copy and repoint (inventory patchExerciseField). */
  const patchExercise = (key: string, patch: { machineId?: string | null; laterality?: string }, machine?: Machine | null) => {
    const e = exs.find((x) => x.key === key); if (!e) return;
    let target = e.exerciseId, custom = e.isCustom, nameNow = e.name;
    const ok = attempt(() => {
      if (e.isCustom) call("exercise.update", { id: e.exerciseId, patch });
      else { const f = call("exercise.fork", { id: e.exerciseId, patch }); target = f.id; custom = true; nameNow = f.name; }
      return true;
    }, "Couldn't save the change.");
    if (!ok) return;
    patchEx(key, (x) => ({
      ...x, exerciseId: target, isCustom: custom, name: nameNow,
      machineId: patch.machineId !== undefined ? patch.machineId : x.machineId, machineName: patch.machineId !== undefined ? (machine ? [machine.brand, machine.name].filter(Boolean).join(" · ") : null) : x.machineName,
      defaultLaterality: patch.laterality ? (patch.laterality as Laterality) : x.defaultLaterality,
      sets: patch.laterality ? x.sets.map((s) => ({ ...s, laterality: patch.laterality as Laterality })) : x.sets,
    }));
  };

  const save = (skipUnmatched = false) => {
    if (saving) return;
    if (unmatched.length && !skipUnmatched) { setConfirmUnmatched(true); return; }
    setSaving(true); setSaveErr(null);
    const input = toInput(name, folderId, note, exs, u);
    const r = attempt(() => (id ? (call("routine.update", { routineId: id, input }), true) : call("routine.create", { input })), "Save failed (your draft is safe).");
    setSaving(false);
    if (!r) { setSaveErr("Save failed. Your draft is safe; try again."); return; }
    router.replace("/plan");
  };

  const meterInput = useMemo(() => (ready ? toInput(name, folderId, note, exs, u) : null), [ready, name, folderId, note, exs, u]);
  const meter: RoutineMeter | null = useMemo(() => {
    if (!meterInput || !folderId || exs.length === 0) return null;
    try { return call("routine.meter", { folderId, routineId: id, draft: meterInput }); } catch { return null; }
  }, [meterInput, folderId, id]); // eslint-disable-line react-hooks/exhaustive-deps

  const curEx = menu ? exs.find((e) => e.key === menu.key) : null;
  const idx = curEx ? exs.indexOf(curEx) : -1;
  const folder = folders.find((f) => f.id === folderId);
  const loadErr = id && !detail.data && !ready;

  return (
    <Page testID="screen-routine-edit" title={id ? "Edit routine" : "New routine"}
      footer={<Button testID="routine-save" label={saving ? "Saving…" : "Save routine"} kind="fern" full disabled={saving || !ready || exs.length === 0} onPress={() => save()} />}>
      {loadErr ? <Text testID="routine-detail-status" tone="danger">Couldn't load this routine. Go back and reopen it before editing.</Text> : null}
      <TextField testID="routine-name" label="Routine name" value={name} onChangeText={setName} placeholder="Like Push day" returnKeyType="done" />
      {!name.trim() && exs.length ? <Text testID="routine-name-suggested" variant="caption" tone="secondary">Left empty, it is saved as &ldquo;{suggestName(exs)}&rdquo;.</Text> : null}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <Pressable testID="routine-folder-select" accessibilityRole="button" accessibilityLabel={`Folder: ${folder?.name ?? "No folder"}`} onPress={() => setFolderSheet(true)}
        style={{ flex: 1, minHeight: 48, justifyContent: "center" }}>
        <Text variant="caption" tone="secondary">Folder</Text>
        <Text variant="bodyStrong">{folder?.name ?? "No folder"}</Text>
      </Pressable>
      {note || notes.routine ? null : <Button testID="routine-note-add" label="Add note" kind="ghost" onPress={() => setNotes((n) => ({ ...n, routine: true }))} />}
      </View>
      {note || notes.routine ? <TextField testID="routine-note" label="Routine note" value={note} onChangeText={setNote} multiline placeholder="Optional" style={{ minHeight: 56, textAlignVertical: "top" }} /> : null}
      {saveErr ? <Text testID="routine-save-error" tone="danger">{saveErr}</Text> : null}
      {meter ? <MeterRail m={meter} folderName={folder?.name ?? null} open={meterOpen} onToggle={() => setMeterOpen((o) => !o)} /> : null}

      {reorder ? (
        <View testID="routine-ex-reorder" style={{ gap: 8 }}>
          <DragList testPrefix="reorder-ex" items={exs.map((e) => ({ key: e.key, e }))} rowHeight={56}
            render={(it) => <Text variant="bodyStrong" numberOfLines={1} style={{ paddingLeft: 12 }}>{it.e.name}</Text>}
            onReorder={(keys) => setExs((l) => keys.map((k) => l.find((x) => x.key === k)!))} />
          <Button testID="routine-reorder-done" label="Done" kind="fern" onPress={() => setReorder(false)} />
        </View>
      ) : null}
      {!reorder ? exs.map((e) => <ExCard key={e.key} noteOpen={!!notes[e.key]} e={e} i={exs.indexOf(e)} u={u} patchSet={patchSet} patchEx={patchEx} onMenu={(m) => setMenu(m)} />) : null}

      {unmatched.length ? (
        <Block>
          <Text variant="bodyStrong" tone="attn">{unmatched.length} line{unmatched.length === 1 ? "" : "s"} didn't match your library</Text>
          {unmatched.map((l) => (
            <View key={l.id} style={{ gap: 4 }}>
              <Text>{l.name} · {l.sets}×{l.reps}{l.repsMax ? `-${l.repsMax}` : ""}</Text>
              <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <Button testID={`unmatched-pick-${l.id}`} label="Pick manually" kind="ghost" onPress={() => setPicker({ mode: "match", line: l })} />
                <Button testID={`unmatched-create-${l.id}`} label="Create exercise" kind="ghost" onPress={() => router.push({ pathname: "/exercises/edit", params: { name: l.name } })} />
                <IconButton icon={X} label="Dismiss" onPress={() => setUnmatched((x) => x.filter((y) => y.id !== l.id))} />
              </View>
            </View>
          ))}
        </Block>
      ) : null}
      {unparsed.length ? (
        <Block>
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <Text testID="routine-unparsed" variant="bodyStrong" style={{ flex: 1 }}>Couldn't read {unparsed.length} line{unparsed.length === 1 ? "" : "s"}</Text>
            <IconButton icon={X} label="Dismiss unreadable lines" onPress={() => setUnparsed([])} />
          </View>
          {unparsed.map((l, i) => <Text key={i} tone="secondary" numberOfLines={1}>{l}</Text>)}
        </Block>
      ) : null}
      {overflow ? (
        <Block><View style={{ flexDirection: "row", alignItems: "center" }}>
          <Text testID="routine-paste-overflow" style={{ flex: 1 }}>Exercises beyond 50 per paste were left out.</Text>
          <IconButton icon={X} label="Dismiss overflow notice" onPress={() => setOverflow(false)} />
        </View></Block>
      ) : null}

      {!reorder ? <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        <Button testID="routine-add-exercise-btn" label="Add exercise" kind="fern" disabled={!ready} icon={<Plus size={18} color={c.onAccent} weight="bold" />} onPress={() => setPicker({ mode: "add" })} />
        <Button testID="routine-paste-btn" label="Paste workout" kind="ghost" disabled={!ready} onPress={() => { setPasteErr(null); setPaste(true); }} />
      </View> : null}

      {/* exercise menu */}
      <Sheet visible={menu?.kind === "ex" && !!curEx} onClose={() => setMenu(null)} title={curEx?.name}>
        {curEx ? <ExMenu e={curEx} i={idx} n={exs.length} close={() => setMenu(null)}
          addWarmup={() => patchEx(curEx.key, (e) => { const f = e.sets[0]; return { ...e, sets: [{ ...newSet(f ?? null, e.defaultLaterality), setType: "warmup", rirMin: "", rirMax: "" }, ...e.sets] }; })}
          addNote={curEx.note || notes[curEx.key] ? null : () => setNotes((n) => ({ ...n, [curEx.key]: true }))}
          swap={() => setPicker({ mode: "swap", key: curEx.key })}
          topSet={() => patchEx(curEx.key, (e) => ({ ...e, sets: e.sets.map((s, i) => (s.setType === "warmup" ? s : { ...s, rirMin: i === 0 ? "1" : "2", rirMax: i === 0 ? "1" : "3" })) }))}
          reps={(a, b) => patchEx(curEx.key, (e) => ({ ...e, sets: e.sets.map((s) => ({ ...s, reps: String(a), repsMax: String(b) })) }))}
          rir={(a, b) => patchEx(curEx.key, (e) => ({ ...e, sets: e.sets.map((s) => (s.setType === "warmup" ? s : { ...s, rirMin: String(a), rirMax: String(b) })) }))}
          lat={(l) => patchEx(curEx.key, (e) => ({ ...e, sets: e.sets.map((s) => ({ ...s, laterality: l })) }))}
          defLat={(l) => patchExercise(curEx.key, { laterality: l })}
          machine={() => { setMachineFor(curEx.key); setMenu(null); }}
          removeMachine={() => { patchExercise(curEx.key, { machineId: null }, null); setMenu(null); }}
          move={(d) => { move(curEx.key, d); setMenu(null); }}
          reorderAll={() => { setMenu(null); setReorder(true); }}
          remove={() => { setExs((l) => l.filter((x) => x.key !== curEx.key)); setMenu(null); }} /> : null}
      </Sheet>
      {/* set menu */}
      <Sheet visible={menu?.kind === "set"} onClose={() => setMenu(null)} title="Set options">
        {menu?.kind === "set" ? (() => {
          const e = exs.find((x) => x.key === menu.key); const s = e?.sets.find((x) => x.key === menu.set);
          if (!e || !s) return null;
          return <>
            <Text variant="label" tone="secondary" weight="semibold">Type</Text>
            <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
              {(["normal", "warmup", "failure", "drop"] as const).map((t) => <Chip key={t} label={{ normal: "Normal", warmup: "Warm-up", failure: "Failure", drop: "Drop" }[t]} selected={s.setType === t} onPress={() => patchSet(e.key, s.key, { setType: t })} />)}
            </View>
            <Text variant="label" tone="secondary" weight="semibold">Sides</Text>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Chip label="Both together" selected={s.laterality === "bilateral"} onPress={() => { patchSet(e.key, s.key, { laterality: "bilateral" }); setMenu(null); }} />
              <Chip label="Per side" selected={s.laterality === "unilateral"} onPress={() => { patchSet(e.key, s.key, { laterality: "unilateral" }); setMenu(null); }} />
            </View>
            <MenuRow testID="set-remove" label="Remove set" danger icon={<Trash size={22} color={c.danger} />} onPress={() => { patchEx(e.key, (x) => ({ ...x, sets: x.sets.filter((y) => y.key !== s.key) })); setMenu(null); }} />
          </>;
        })() : null}
      </Sheet>
      <Sheet visible={folderSheet} onClose={() => setFolderSheet(false)} title="Folder">
        <MenuRow label="No folder" selected={folderId == null} onPress={() => { setFolderId(null); setFolderSheet(false); }} />
        {folders.map((f: RoutineFolder) => <MenuRow key={f.id} label={f.name} selected={folderId === f.id} onPress={() => { setFolderId(f.id); setFolderSheet(false); }} />)}
      </Sheet>
      <Sheet visible={paste} onClose={() => setPaste(false)} title="Paste workout">
        <TextField testID="routine-paste-textarea" label="One exercise per line, like Bench press 3x8-10" value={pasteText} onChangeText={setPasteText} multiline numberOfLines={6} style={{ minHeight: 140, textAlignVertical: "top" }} autoCorrect={false} />
        {pasteErr ? <Text tone="danger">{pasteErr}</Text> : null}
        <Button testID="routine-paste-parse-btn" label="Parse" kind="fern" disabled={!pasteText.trim()} onPress={doParse} full />
      </Sheet>
      <Dialog visible={confirmUnmatched} onClose={() => setConfirmUnmatched(false)} title="Save without pasted lines?" body={`${unmatched.length} pasted line${unmatched.length === 1 ? " isn't" : "s aren't"} matched and will be left out.`} confirm="Save anyway" onConfirm={() => save(true)} />
      <MachineAttachSheet visible={!!machineFor} title="Attach a machine" currentId={exs.find((e) => e.key === machineFor)?.machineId ?? null} onClose={() => setMachineFor(null)}
        onAttach={(m) => { const k = machineFor; setMachineFor(null); if (k) patchExercise(k, { machineId: m?.id ?? null }, m); }} />
      <ExercisePicker visible={!!picker} title={picker?.mode === "swap" ? "Swap exercise" : picker?.mode === "match" ? "Match exercise" : "Add exercise"}
        initialQuery={picker?.mode === "match" ? picker.line.name.split(" ").sort((a, b) => b.length - a.length)[0] : ""}
        exclude={picker?.mode === "swap" ? undefined : undefined} onPick={onPick} onClose={() => setPicker(null)}
        onCreate={(n) => { setPicker(null); router.push({ pathname: "/exercises/edit", params: { name: n } }); }} />
    </Page>
  );
}

/** "95 kg × 5-8 · RIR 1-3 · per side" for a closed set line. */
function setLine(s: DSet, f: ReturnType<typeof fieldsOf>, u: string) {
  const range = (a: string, b: string) => (b && b !== a ? `${a || "–"}-${b}` : a);
  const load = f.weight && s.weight ? `${s.weight} ${u}` : null;
  const reps = f.reps && (s.reps || s.repsMax) ? `${range(s.reps, s.repsMax)}${load ? "" : " reps"}` : null;
  const rir = range(s.rirMin, s.rirMax);
  return [
    [load, reps].filter(Boolean).join(" × ") || null, f.duration && s.dur ? s.dur : null, f.distance && s.dist ? `${s.dist} ${u === "lb" ? "mi" : "km"}` : null,
    f.reps && rir ? `stop with ${rir} to spare` : null, f.reps && s.laterality === "unilateral" ? "per side" : null,
  ].filter(Boolean).join(" · ") || "Set targets";
}

function ExCard({ e, i, u, noteOpen, patchSet, patchEx, onMenu }: { noteOpen: boolean; e: DEx; i: number; u: string; patchSet: (k: string, s: string, p: Partial<DSet>) => void; patchEx: (k: string, f: (e: DEx) => DEx) => void; onMenu: (m: Menu) => void }) {
  const { c } = useTheme();
  const f = fieldsOf(e.type);
  const [open, setOpen] = useState<string | null>(null);
  return (
    <Block>
      <View testID={`routine-ex-${i}`} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="heading" numberOfLines={2}>{e.name}</Text>
          {e.machineName || e.defaultLaterality === "unilateral" ? <Text variant="label" tone="secondary">{[e.machineName, e.defaultLaterality === "unilateral" ? "Per side by default" : null].filter(Boolean).join(" · ")}</Text> : null}
        </View>
        <IconButton testID={`routine-ex-${i}-menu`} icon={DotsThree} label="Exercise options" onPress={() => onMenu({ kind: "ex", key: e.key })} />
      </View>
      {e.note || noteOpen ? <TextField testID={`routine-ex-${i}-note`} label="Note (shows every workout)" value={e.note} onChangeText={(t) => patchEx(e.key, (x) => ({ ...x, note: t }))} /> : null}
      {e.sets.map((s, si) => {
        const uni = s.laterality === "unilateral" && f.reps;
        const isOpen = open === s.key;
        const typeName = { warmup: "Warm-up", failure: "To failure", drop: "Drop set", normal: "" }[s.setType];
        const line = setLine(s, f, u);
        return (
          <View key={s.key} testID={`routine-ex-${i}-set-${si}`} style={{ borderRadius: 8, backgroundColor: isOpen ? c.subtle : "transparent", padding: isOpen ? 8 : 0, gap: 8 }}>
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Pressable testID={`routine-ex-${i}-set-${si}-line`} accessibilityRole="button" accessibilityState={{ expanded: isOpen }} accessibilityLabel={`Set ${si + 1}, ${typeName ? `${typeName}, ` : ""}${line}`} accessibilityHint="Opens this set to edit" onPress={() => setOpen(isOpen ? null : s.key)}
                style={{ flex: 1, minHeight: 44, flexDirection: "row", alignItems: "center", gap: 12 }}>
                <Text variant="bodyStrong" tone={s.setType === "normal" ? "secondary" : "attn"} style={{ width: 20, fontVariant: ["tabular-nums"] }}>{{ warmup: "W", failure: "F", drop: "D", normal: String(si + 1) }[s.setType]}</Text>
                <View style={{ flex: 1 }}>
                  <Text variant="bodyStrong" style={{ fontVariant: ["tabular-nums"] }}>{line}</Text>
                  {isOpen && typeName ? <Text variant="label" tone="attn">{typeName}</Text> : null}
                </View>
                {isOpen ? null : <CaretDown size={18} color={c.text2} />}
              </Pressable>
              {isOpen ? <><IconButton testID={`routine-ex-${i}-set-${si}-menu`} icon={DotsThree} label="Set options" onPress={() => onMenu({ kind: "set", key: e.key, set: s.key })} /><IconButton icon={CaretUp} size={18} label="Close this set" onPress={() => setOpen(null)} /></> : null}
            </View>
            {isOpen ? <View style={{ gap: 8 }}>
              {f.weight ? <AdjustField testID={`routine-ex-${i}-set-${si}-weight`} label={`Weight (${u})${uni ? " · both sides" : ""}`} value={s.weight} onChange={(v) => patchSet(e.key, s.key, { weight: v })} deltas={WEIGHT_DELTAS} /> : null}
              {f.reps && !uni ? <AdjustField testID={`routine-ex-${i}-set-${si}-reps`} label="Reps" integer value={s.reps} onChange={(v) => patchSet(e.key, s.key, { reps: v })} deltas={REPS_DELTAS} /> : null}
              {f.reps && uni ? <View style={{ gap: 4 }}>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <Text testID={`routine-ex-${i}-set-${si}-side-l`} variant="caption" tone="secondary" weight="semibold" style={{ flex: 1 }}>LEFT</Text>
                  <Text testID={`routine-ex-${i}-set-${si}-side-r`} variant="caption" tone="secondary" weight="semibold" style={{ flex: 1 }}>RIGHT</Text>
                </View>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <AdjustField compact integer testID={`routine-ex-${i}-set-${si}-reps-l`} label="Reps" value={s.reps} onChange={(v) => patchSet(e.key, s.key, { reps: v })} deltas={REPS_DELTAS_COMPACT} />
                  <AdjustField compact integer testID={`routine-ex-${i}-set-${si}-reps-r`} label="Reps" value={s.reps} onChange={(v) => patchSet(e.key, s.key, { reps: v })} deltas={REPS_DELTAS_COMPACT} />
                </View>
              </View> : null}
              <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
                {f.reps ? <NumField testID={`routine-ex-${i}-set-${si}-reps-max`} label="Reps max (optional)" placeholder="opt." value={s.repsMax} onChange={(v) => patchSet(e.key, s.key, { repsMax: v })} keyboard="number-pad" /> : null}
                {f.duration ? <NumField testID={`routine-ex-${i}-set-${si}-time`} label="Time (mm:ss)" value={s.dur} onChange={(v) => patchSet(e.key, s.key, { dur: v })} keyboard="default" /> : null}
                {f.distance ? <NumField testID={`routine-ex-${i}-set-${si}-dist`} label={u === "lb" ? "Miles" : "Km"} value={s.dist} onChange={(v) => patchSet(e.key, s.key, { dist: v })} /> : null}
              </View>
              {f.reps ? <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-end" }}>
                <View style={{ justifyContent: "flex-end", minHeight: 48 }}><View style={{ flexDirection: "row", alignItems: "center" }}><Text variant="caption" tone="secondary">To spare</Text><InfoTip id="rir" /></View></View>
                <NumField testID={`routine-ex-${i}-set-${si}-rir-min`} label="Min" value={s.rirMin} onChange={(v) => patchSet(e.key, s.key, { rirMin: v })} keyboard="number-pad" />
                <NumField testID={`routine-ex-${i}-set-${si}-rir-max`} label="Max" value={s.rirMax} onChange={(v) => patchSet(e.key, s.key, { rirMax: v })} keyboard="number-pad" />
              </View> : null}
            </View> : null}
          </View>
        );
      })}
      <Button testID={`routine-ex-${i}-add-set`} label="Add set" kind="ghost" icon={<Plus size={18} color={c.text} />} onPress={() => patchEx(e.key, (x) => ({ ...x, sets: [...x.sets, newSet(x.sets[x.sets.length - 1] ? { ...x.sets[x.sets.length - 1]!, setType: "normal" } : null, x.defaultLaterality)] }))} />
    </Block>
  );
}

function MeterRail({ m, folderName, open, onToggle }: { m: RoutineMeter; folderName: string | null; open: boolean; onToggle: () => void }) {
  const { c } = useTheme();
  return (
    <View testID="meter-rail" style={{ borderRadius: 12, backgroundColor: c.subtle }}>
      <Pressable testID="meter-rail-toggle" accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={onToggle} style={{ minHeight: 52, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingVertical: 8 }}>
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong" numberOfLines={1}>{folderName ? "Weekly sets, whole folder" : "Weekly sets"}</Text>
          <Text variant="label" tone="secondary">{m.inBand} of {m.rows.length} muscles in 10-20{m.headsUps.length ? ` · ${m.headsUps.length} heads-up${m.headsUps.length === 1 ? "" : "s"}` : ""}</Text>
        </View>
        {open ? <CaretUp size={20} color={c.text2} /> : <CaretDown size={20} color={c.text2} />}
      </Pressable>
      {open ? (
        <View style={{ paddingHorizontal: 16, paddingBottom: 12, gap: 8 }}>
          {m.rows.slice(0, 12).map((r) => {
            const pct = Math.min(1, r.total / 20);
            const ok = r.total >= 10 && r.total <= 20;
            return (
              <View key={r.muscle} style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 28 }}>
                <Text variant="label" style={{ width: 108 }} numberOfLines={1}>{r.label}</Text>
                <View style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: c.hover }}><View style={{ width: `${pct * 100}%`, height: 6, borderRadius: 3, backgroundColor: ok ? c.accent : c.field }} /></View>
                <Text variant="label" tone="secondary" style={{ width: 36, textAlign: "right", fontVariant: ["tabular-nums"] }}>{Math.round(r.total * 10) / 10}</Text>
              </View>
            );
          })}
          {m.headsUps.slice(0, 3).map((h, i) => <Text key={i} variant="caption" tone="attn">{plainWords(h.message)}</Text>)}
        </View>
      ) : null}
    </View>
  );
}

function ExMenu(p: {
  e: DEx; i: number; n: number; close: () => void; addWarmup: () => void; addNote: (() => void) | null; swap: () => void; topSet: () => void; reps: (a: number, b: number) => void; rir: (a: number, b: number) => void;
  lat: (l: Laterality) => void; defLat: (l: Laterality) => void; machine: () => void; removeMachine: () => void; move: (d: number) => void; reorderAll: () => void; remove: () => void;
}) {
  const { c } = useTheme();
  const done = (f: () => void) => () => { f(); p.close(); };
  const f = fieldsOf(p.e.type);
  const head = { marginTop: 12 } as const;
  const wrap = { flexDirection: "row", gap: 8, flexWrap: "wrap" } as const;
  const sides = p.e.sets.every((s) => s.laterality === "unilateral") ? "unilateral" : p.e.sets.every((s) => s.laterality === "bilateral") ? "bilateral" : null;
  return (
    <ScrollView style={{ maxHeight: 560 }} contentContainerStyle={{ gap: 4 }}>
      <MenuRow testID="menu-swap" label="Swap exercise" onPress={() => { p.close(); p.swap(); }} />
      <MenuRow testID="menu-warmup" label="Add warm-up set" onPress={done(p.addWarmup)} />
      {p.addNote ? <MenuRow testID="menu-note" label="Add note" onPress={done(p.addNote)} /> : null}
      <MenuRow testID="menu-machine" label={p.e.machineId ? `Change machine: ${p.e.machineName ?? ""}` : "Attach machine"} onPress={p.machine} />
      {p.e.machineId ? <MenuRow testID="menu-machine-remove" label="Remove machine" onPress={p.removeMachine} /> : null}
      {f.reps ? <>
        <Text variant="label" tone="secondary" weight="semibold" style={head}>Set every set to</Text>
        <View style={wrap}>{REP_PRESETS.map((r) => <Chip key={r.label} label={r.label} onPress={done(() => p.reps(r.min, r.max))} />)}</View>
        <View style={[wrap, { marginTop: 4 }]}>{RIR_PRESETS.map((r) => <Chip key={r.label} label={r.label} onPress={done(() => p.rir(r.min, r.max))} />)}</View>
        <MenuRow testID="menu-topset" label="Heaviest set first" sub="Stop set 1 with 1 to spare, the rest with 2 or 3" onPress={done(p.topSet)} />
      </> : null}
      <Text variant="label" tone="secondary" weight="semibold" style={head}>Sides in this routine</Text>
      <View style={wrap}>
        <Chip label="Both together" selected={sides === "bilateral"} onPress={done(() => p.lat("bilateral"))} />
        <Chip label="Per side" selected={sides === "unilateral"} onPress={done(() => p.lat("unilateral"))} />
      </View>
      <Text variant="label" tone="secondary" weight="semibold" style={head}>Sides for this exercise everywhere</Text>
      <View style={wrap}>
        <Chip label="Both together" selected={p.e.defaultLaterality === "bilateral"} onPress={done(() => p.defLat("bilateral"))} />
        <Chip label="Per side" selected={p.e.defaultLaterality === "unilateral"} onPress={done(() => p.defLat("unilateral"))} />
      </View>
      {p.n > 1 ? <>
        <Text variant="label" tone="secondary" weight="semibold" style={head}>Order</Text>
        <View style={wrap}>
          {p.i > 0 ? <Button testID="menu-up" label="Up" kind="ghost" icon={<ArrowUp size={20} color={c.text} />} onPress={() => p.move(-1)} /> : null}
          {p.i < p.n - 1 ? <Button testID="menu-down" label="Down" kind="ghost" icon={<ArrowDown size={20} color={c.text} />} onPress={() => p.move(1)} /> : null}
          <Button testID="menu-reorder" label="Drag all" kind="ghost" onPress={p.reorderAll} />
        </View>
      </> : null}
      <MenuRow testID="menu-remove" label="Remove exercise" danger icon={<Trash size={22} color={c.danger} />} onPress={p.remove} />
    </ScrollView>
  );
}
