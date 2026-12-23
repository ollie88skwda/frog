"use no memo";
import { useRouter } from "expo-router";
import { ArrowDown, ArrowUp, CaretDown, CaretUp, DotsThree, Plus, Trash, X } from "phosphor-react-native";
import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { useCall, useEngine, type ExerciseListItem, type Laterality, type Machine, type RoutineFolder } from "../../engine";
import { useTheme } from "../../theme";
import { Button, Chip, Dialog, IconButton, MenuRow, NavGroup, NavItem, Page, Sheet, Text, TextField, useUnsavedGuard } from "../../ui";
import { plainWords } from "../words";
import { fieldsOf } from "../library/taxonomy";
import { ExercisePicker } from "../library/Picker";
import { MachineAttachSheet } from "../machines/MachineAttach";
import { DEx, DSet, draftFromDetail, exFromExercise, newSet, nk, REP_PRESETS, RIR_PRESETS, suggestName, toInput } from "./draft";
import { num, useWeightUnit } from "./format";
import { DragList } from "./DragList";
import type { PasteLine, RoutineMeter } from "../../engine";
import { Block, NumField, useAttempt } from "./parts";
import { RulerField } from "./RulerField";
import { SegBar } from "./SegBar";
import { useStartFromPlan } from "./start";
import { expectCreated } from "../library/created";
import { InfoTip } from "../lessons/InfoTip";

type Unmatched = { id: string; name: string; sets: number; reps: number; repsMax: number | null };

export function RoutineEditScreen({ id, folder: inFolder }: { id: string | null; /** a new routine starts in this folder */ folder?: string }) {
  const { c } = useTheme();
  const router = useRouter();
  const call = useCall();
  const start = useStartFromPlan();
  const attempt = useAttempt();
  const u = useWeightUnit();
  const detail = useEngine("routine.detail", id ? { routineId: id } : { routineId: "" });
  const folders = useEngine("routine.folders", {}).data ?? [];
  const lib = useEngine("exercise.list", { filter: { limit: 2000 } }).data ?? [];
  const machines = useEngine("machine.list", {}).data ?? [];
  const exDetail = (eid: string) => call("exercise.get", { id: eid });

  const [name, setName] = useState("");
  const [folderId, setFolderId] = useState<string | null>(inFolder ?? null);
  const [note, setNote] = useState("");
  const [exs, setExs] = useState<DEx[]>([]);
  const [ready, setReady] = useState(!id);
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState<string | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [setAll, setSetAll] = useState<string | null>(null);
  /** What is stored; anything else is an unsaved change. */
  const [saved, setSaved] = useState<string | null>(null);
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
    const rows = draftFromDetail(d, u, (eid) => {
      const e = lib.find((x) => x.id === eid);
      const full = e ? null : exDetail(eid);
      return { type: e?.exerciseType ?? full?.exerciseType ?? "weight_reps", isCustom: e?.isCustom ?? full?.isCustom ?? false, machineId: e?.machineId ?? full?.machineId ?? null, machineName: machineName(e?.machineId ?? full?.machineId ?? null), lat: (e?.laterality ?? full?.laterality) === "unilateral" ? "unilateral" : "bilateral" };
    });
    setExs(rows);
    setSaved(JSON.stringify(toInput(d.routine.name, d.routine.folderId, d.routine.description ?? "", rows, u)));
    setReady(true);
  }, [detail.data]); // eslint-disable-line react-hooks/exhaustive-deps

  const patchEx = (key: string, f: (e: DEx) => DEx) => setExs((l) => l.map((e) => (e.key === key ? f(e) : e)));
  const patchSet = (key: string, sk: string, p: Partial<DSet>) => patchEx(key, (e) => ({ ...e, sets: e.sets.map((s) => (s.key === sk ? { ...s, ...p } : s)) }));
  const move = (key: string, d: number) => setExs((l) => { const i = l.findIndex((e) => e.key === key), j = i + d; if (i < 0 || j < 0 || j >= l.length) return l; const n = [...l]; [n[i], n[j]] = [n[j]!, n[i]!]; return n; });

  const fromPick = (e: ExerciseListItem, line?: Unmatched) => {
    const full = call("exercise.get", { id: e.id });
    const dx = exFromExercise({ id: e.id, name: e.name, exerciseType: e.exerciseType, isCustom: e.isCustom, machineId: e.machineId, laterality: e.laterality, defaultRepsMin: full?.defaultRepsMin ?? 8, defaultRepsMax: full?.defaultRepsMax ?? 12 }, machineName(e.machineId), line?.sets ?? 3);
    if (line) dx.sets = dx.sets.map((s) => ({ ...s, reps: String(line.reps), repsMax: line.repsMax != null ? String(line.repsMax) : "" }));
    return dx;
  };
  const place = (e: ExerciseListItem, p: NonNullable<typeof picker>) => {
    if (p.mode === "add") setExs((l) => [...l, fromPick(e)]);
    else if (p.mode === "match") {
      const same = (x: Unmatched) => x.name.toLowerCase() === p.line.name.toLowerCase();
      setUnmatched((l) => { const twins = l.filter(same); setExs((x) => [...x, ...twins.map((t) => fromPick(e, t))]); return l.filter((x) => !same(x)); });
    } else {
      const full = call("exercise.get", { id: e.id });
      patchEx(p.key, (old) => {
        const fresh = fromPick(e);
        return { ...fresh, key: old.key, note: old.note, restSec: old.restSec, supersetGroup: old.supersetGroup, repClass: old.repClass, sets: old.sets.map((s) => ({ ...s, from: undefined, weight: "", laterality: fresh.defaultLaterality })), isCustom: full?.isCustom ?? false };
      });
    }
  };

  const onPick = (e: ExerciseListItem) => { const p = picker; setPicker(null); if (p) place(e, p); };
  const addMany = (list: ExerciseListItem[]) => { setPicker(null); setExs((l) => [...l, ...list.map((e) => fromPick(e))]); };
  /** Make a new exercise, then come back with it already in place. */
  const createNew = (name: string, p: NonNullable<typeof picker>) => {
    setPicker(null);
    expectCreated((eid) => {
      const e = call("exercise.get", { id: eid });
      if (e) place({ ...e, muscleTargets: e.muscleTargets ?? [] } as unknown as ExerciseListItem, p);
    });
    router.push({ pathname: "/exercises/edit", params: { name, returnTo: "routine" } });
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

  /** The machine belongs to the exercise, so it is saved at once: on your own exercise in place, else on a private copy. */
  const attachMachine = (key: string, machine: Machine | null) => {
    const e = exs.find((x) => x.key === key); if (!e) return;
    const patch = { machineId: machine?.id ?? null };
    const to = attempt(() => {
      if (e.isCustom) { call("exercise.update", { id: e.exerciseId, patch }); return { exerciseId: e.exerciseId, name: e.name }; }
      const f = call("exercise.fork", { id: e.exerciseId, patch });
      return { exerciseId: f.id, name: f.name };
    }, "Couldn't save the machine.");
    if (to) patchEx(key, (x) => ({ ...x, ...to, isCustom: true, machineId: patch.machineId, machineName: machine ? [machine.brand, machine.name].filter(Boolean).join(" · ") : null }));
  };

  const now = ready ? JSON.stringify(toInput(name, folderId, note, exs, u)) : null;
  const dirty = id ? saved != null && now !== saved : exs.length > 0 || !!name.trim() || !!note.trim() || unmatched.length > 0;
  const guard = useUnsavedGuard(dirty);
  const save = (skipUnmatched = false) => {
    if (saving) return;
    if (unmatched.length && !skipUnmatched) { setConfirmUnmatched(true); return; }
    setSaving(true); setSaveErr(null);
    const input = toInput(name, folderId, note, exs, u);
    const r = attempt(() => (id ? (call("routine.update", { routineId: id, input }), true) : call("routine.create", { input })), "Save failed (your draft is safe).");
    setSaving(false);
    if (!r) { setSaveErr("Save failed. Your draft is safe; try again."); return; }
    guard.allow();
    router.replace("/plan");
  };

  const meterInput = useMemo(() => (ready ? toInput(name, folderId, note, exs, u) : null), [ready, name, folderId, note, exs, u]);
  const meter: RoutineMeter | null = useMemo(() => {
    if (!meterInput || !folderId || exs.length === 0) return null;
    try { return call("routine.meter", { folderId, routineId: id, draft: meterInput }); } catch { return null; }
  }, [meterInput, folderId, id]); // eslint-disable-line react-hooks/exhaustive-deps

  const curEx = menu ? exs.find((e) => e.key === menu) : null;
  const allEx = setAll ? exs.find((e) => e.key === setAll) : null;
  const idx = curEx ? exs.indexOf(curEx) : -1;
  const folder = folders.find((f) => f.id === folderId);
  const loadErr = id && !detail.data && !ready;

  return (
    <Page fallback="/plan" testID="screen-routine-edit" title={id ? "Routine" : "New routine"}
      footer={reorder ? <Button testID="routine-reorder-done" label="Done" full onPress={() => setReorder(false)} />
        : id && !dirty ? <Button testID="routine-start" label="Start workout" full disabled={!ready} onPress={() => start(id)} />
        : <Button testID="routine-save" label={saving ? "Saving…" : "Save routine"} full disabled={saving || !ready || exs.length === 0} onPress={() => save()} />}>
      {loadErr ? <Text testID="routine-detail-status" tone="danger">Couldn't load this routine. Go back and reopen it before editing.</Text> : null}
      <TextField testID="routine-name" label="Routine name" value={name} onChangeText={setName} placeholder={exs.length ? suggestName(exs) : "Like Push day"} returnKeyType="done" />
      <NavGroup><NavItem testID="routine-folder-select" title="Folder" value={folder?.name ?? "No folder"} onPress={() => setFolderSheet(true)} /></NavGroup>
      {note || notes.routine
        ? <TextField testID="routine-note" label="Routine note" value={note} onChangeText={setNote} multiline style={{ minHeight: 56, textAlignVertical: "top" }} />
        : <Button testID="routine-note-add" label="Add note" kind="ghost" onPress={() => setNotes((n) => ({ ...n, routine: true }))} />}
      {saveErr ? <Text testID="routine-save-error" tone="danger">{saveErr}</Text> : null}

      {reorder ? (
        <View testID="routine-ex-reorder" style={{ gap: 8 }}>
          <DragList testPrefix="reorder-ex" items={exs.map((e) => ({ key: e.key, e }))} rowHeight={56}
            render={(it) => <Text variant="bodyStrong" numberOfLines={2} style={{ paddingLeft: 12, flex: 1 }}>{it.e.name}</Text>}
            onReorder={(keys) => setExs((l) => keys.map((k) => l.find((x) => x.key === k)!))} />
        </View>
      ) : null}
      {!reorder ? exs.map((e) => <ExCard key={e.key} noteOpen={!!notes[e.key]} e={e} i={exs.indexOf(e)} u={u} patchSet={patchSet} patchEx={patchEx} onMenu={() => setMenu(e.key)} />) : null}

      {unmatched.length ? (
        <Block>
          <Text variant="bodyStrong" tone="attn">{unmatched.length} line{unmatched.length === 1 ? "" : "s"} didn't match your library</Text>
          {unmatched.map((l) => (
            <View key={l.id} style={{ gap: 4 }}>
              <Text>{l.name} · {l.sets}×{l.reps}{l.repsMax ? `-${l.repsMax}` : ""}</Text>
              <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <Button testID={`unmatched-pick-${l.id}`} label="Pick manually" kind="ghost" onPress={() => setPicker({ mode: "match", line: l })} />
                <Button testID={`unmatched-create-${l.id}`} label="Create exercise" kind="ghost" onPress={() => createNew(l.name, { mode: "match", line: l })} />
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
          {unparsed.map((l, i) => <Text key={i} tone="secondary">{l}</Text>)}
        </Block>
      ) : null}
      {overflow ? (
        <Block><View style={{ flexDirection: "row", alignItems: "center" }}>
          <Text testID="routine-paste-overflow" style={{ flex: 1 }}>Exercises beyond 50 per paste were left out.</Text>
          <IconButton icon={X} label="Dismiss overflow notice" onPress={() => setOverflow(false)} />
        </View></Block>
      ) : null}

      {!reorder ? <View style={{ gap: 8 }}>
        <Button testID="routine-add-exercise-btn" label="Add exercise" kind="ghost" full disabled={!ready} icon={<Plus size={18} color={c.text} weight="bold" />} onPress={() => setPicker({ mode: "add" })} />
        <Button testID="routine-paste-btn" label="Paste workout" kind="ghost" full disabled={!ready} onPress={() => { setPasteErr(null); setPaste(true); }} />
      </View> : null}
      {!reorder && meter ? <MeterRail m={meter} folderName={folder?.name ?? null} open={meterOpen} onToggle={() => setMeterOpen((o) => !o)} /> : null}

      <Sheet scroll visible={!!curEx} onClose={() => setMenu(null)} title={curEx?.name}>
        {curEx ? <ExMenu e={curEx} i={idx} n={exs.length} close={() => setMenu(null)}
          addWarmup={() => patchEx(curEx.key, (e) => { const f = e.sets[0]; return { ...e, sets: [{ ...newSet(f ?? null, e.defaultLaterality), setType: "warmup", rirMin: "", rirMax: "" }, ...e.sets] }; })}
          addNote={curEx.note || notes[curEx.key] ? null : () => setNotes((n) => ({ ...n, [curEx.key]: true }))}
          swap={() => setPicker({ mode: "swap", key: curEx.key })}
          setAll={() => setSetAll(curEx.key)}
          lat={(l) => patchEx(curEx.key, (e) => ({ ...e, sets: e.sets.map((s) => ({ ...s, laterality: l })) }))}
          machine={() => { setMachineFor(curEx.key); setMenu(null); }}
          settings={() => { setMenu(null); router.push(`/exercises/${curEx.exerciseId}`); }}
          move={(d) => { move(curEx.key, d); setMenu(null); }}
          reorderAll={() => { setMenu(null); setReorder(true); }}
          remove={() => { setExs((l) => l.filter((x) => x.key !== curEx.key)); setMenu(null); }} /> : null}
      </Sheet>
      {allEx ? <SetAllSheet e={allEx} close={() => setSetAll(null)} apply={(f) => { patchEx(allEx.key, f); setSetAll(null); }} /> : null}
      <Sheet scroll visible={folderSheet} onClose={() => setFolderSheet(false)} title="Folder">
        <MenuRow label="No folder" selected={folderId == null} onPress={() => { setFolderId(null); setFolderSheet(false); }} />
        {folders.map((f: RoutineFolder) => <MenuRow key={f.id} label={f.name} selected={folderId === f.id} onPress={() => { setFolderId(f.id); setFolderSheet(false); }} />)}
      </Sheet>
      <Sheet visible={paste} onClose={() => setPaste(false)} title="Paste workout" footer={<Button testID="routine-paste-parse-btn" label="Add exercises" full disabled={!pasteText.trim()} onPress={doParse} />}>
        <TextField testID="routine-paste-textarea" label="One exercise per line, like Bench press 3x8-10" value={pasteText} onChangeText={setPasteText} multiline numberOfLines={6} style={{ minHeight: 140, textAlignVertical: "top" }} autoCorrect={false} />
        {pasteErr ? <Text tone="danger">{pasteErr}</Text> : null}
      </Sheet>
      <Dialog visible={confirmUnmatched} onClose={() => setConfirmUnmatched(false)} title="Save without pasted lines?" body={`${unmatched.length} pasted line${unmatched.length === 1 ? " isn't" : "s aren't"} matched and will be left out.`} confirm="Save anyway" onConfirm={() => save(true)} />
      <MachineAttachSheet visible={!!machineFor} title="Attach a machine" currentId={exs.find((e) => e.key === machineFor)?.machineId ?? null} onClose={() => setMachineFor(null)}
        onAttach={(m) => { const k = machineFor; setMachineFor(null); if (k) attachMachine(k, m); }} />
      <ExercisePicker visible={!!picker} title={picker?.mode === "swap" ? "Swap exercise" : picker?.mode === "match" ? "Match exercise" : "Add exercises"}
        initialQuery={picker?.mode === "match" ? picker.line.name.split(" ").sort((a, b) => b.length - a.length)[0] : ""}
        onPick={onPick} onPickMany={picker?.mode === "add" ? addMany : undefined} onClose={() => setPicker(null)}
        onCreate={(n, picked) => { if (!picker) return; if (picked.length) addMany(picked); createNew(n, picker); }} />
    </Page>
  );
}

/** "95 kg × 5-8 · RIR 1-3 · one side at a time" for a closed set line. */
function setLine(s: DSet, f: ReturnType<typeof fieldsOf>, u: string) {
  const range = (a: string, b: string) => (b && b !== a ? `${a || "–"}-${b}` : a);
  const load = f.weight && s.weight ? `${s.weight} ${u}` : null;
  const reps = f.reps && (s.reps || s.repsMax) ? `${range(s.reps, s.repsMax)}${load ? "" : " reps"}` : null;
  const rir = range(s.rirMin, s.rirMax);
  return [
    [load, reps].filter(Boolean).join(" × ") || null, f.duration && s.dur ? s.dur : null, f.distance && s.dist ? `${s.dist} ${u === "lb" ? "mi" : "km"}` : null,
    f.reps && rir ? `RIR ${rir}` : null, f.reps && s.laterality === "unilateral" ? "one side at a time" : null,
  ].filter(Boolean).join(" · ") || "Set targets";
}

const text = (v: number | null) => (v == null ? "" : String(v));

function ExCard({ e, i, u, noteOpen, patchSet, patchEx, onMenu }: { noteOpen: boolean; e: DEx; i: number; u: string; patchSet: (k: string, s: string, p: Partial<DSet>) => void; patchEx: (k: string, f: (e: DEx) => DEx) => void; onMenu: () => void }) {
  const { c } = useTheme();
  const f = fieldsOf(e.type);
  const [open, setOpen] = useState<string | null>(null);
  const [tab, setTab] = useState<"weight" | "reps" | "rir">(f.weight ? "weight" : "reps");
  return (
    <Block>
      <View testID={`routine-ex-${i}`} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="heading">{e.name}</Text>
          {e.machineName || e.defaultLaterality === "unilateral" ? <Text variant="label" tone="secondary">{[e.machineName, e.defaultLaterality === "unilateral" ? "One side at a time" : null].filter(Boolean).join(" · ")}</Text> : null}
        </View>
        <IconButton testID={`routine-ex-${i}-menu`} icon={DotsThree} label={`More options for ${e.name}`} onPress={onMenu} />
      </View>
      {e.note || noteOpen ? <TextField testID={`routine-ex-${i}-note`} label="Note (shows every workout)" value={e.note} onChangeText={(t) => patchEx(e.key, (x) => ({ ...x, note: t }))} /> : null}
      {e.sets.map((s, si) => {
        const uni = s.laterality === "unilateral" && f.reps;
        const isOpen = open === s.key;
        const typeName = { warmup: "Warm-up", failure: "To failure", drop: "Drop set", normal: "" }[s.setType];
        const line = setLine(s, f, u);
        const tabs = [...(f.weight ? [{ value: "weight" as const, label: "Weight" }] : []), ...(f.reps ? [{ value: "reps" as const, label: "Reps" }, { value: "rir" as const, label: "RIR" }] : [])];
        const shown = tabs.some((t) => t.value === tab) ? tab : tabs[0]?.value ?? "reps";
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
              {isOpen ? <IconButton icon={CaretUp} size={18} label="Close this set" onPress={() => setOpen(null)} /> : null}
            </View>
            {isOpen ? <View style={{ gap: 8 }}>
              {tabs.length > 1 ? <SegBar prefix={`routine-ex-${i}-set-${si}-tab`} value={shown} onChange={setTab} options={tabs} /> : null}
              {f.weight && shown === "weight" ? <RulerField testID={`routine-ex-${i}-set-${si}-weight`} label={`Weight (${u})${uni ? ", both sides" : ""}`} field="weight" unit={u as "kg" | "lb"} value={num(s.weight)} onChange={(v) => patchSet(e.key, s.key, { weight: text(v) })} /> : null}
              {f.reps && shown === "reps" ? <>
                <RulerField testID={`routine-ex-${i}-set-${si}-reps`} label={uni ? "Reps from, each side" : "Reps from"} field="reps" value={num(s.reps)} onChange={(v) => patchSet(e.key, s.key, { reps: text(v), ...(v != null && num(s.repsMax) != null && num(s.repsMax)! < v ? { repsMax: text(v) } : {}) })} />
                <RulerField testID={`routine-ex-${i}-set-${si}-reps-max`} label="Reps to" field="reps" value={num(s.repsMax)} rest={num(s.reps) ?? 0} onChange={(v) => patchSet(e.key, s.key, { repsMax: text(v), ...(v != null && num(s.reps) != null && num(s.reps)! > v ? { reps: text(v) } : {}) })} />
              </> : null}
              {f.reps && shown === "rir" ? <>
                <View style={{ flexDirection: "row", justifyContent: "flex-end" }}><InfoTip id="rir" /></View>
                <RulerField testID={`routine-ex-${i}-set-${si}-rir-min`} label="RIR from" field="rir" value={num(s.rirMin)} onChange={(v) => patchSet(e.key, s.key, { rirMin: text(v), ...(v == null ? { rirMax: "" } : num(s.rirMax) == null || num(s.rirMax)! < v ? { rirMax: text(v) } : {}) })} />
                <RulerField testID={`routine-ex-${i}-set-${si}-rir-max`} label="RIR to" field="rir" value={num(s.rirMax)} rest={num(s.rirMin) ?? 0} onChange={(v) => patchSet(e.key, s.key, { rirMax: text(v), ...(v != null && num(s.rirMin) != null && num(s.rirMin)! > v ? { rirMin: text(v) } : {}) })} />
              </> : null}
              {f.duration || f.distance ? <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                {f.duration ? <NumField testID={`routine-ex-${i}-set-${si}-time`} label="Time (mm:ss)" value={s.dur} onChange={(v) => patchSet(e.key, s.key, { dur: v })} keyboard="default" /> : null}
                {f.distance ? <NumField testID={`routine-ex-${i}-set-${si}-dist`} label={u === "lb" ? "Miles" : "Km"} value={s.dist} onChange={(v) => patchSet(e.key, s.key, { dist: v })} /> : null}
              </View> : null}
              <Text variant="label" tone="secondary" weight="semibold">Type</Text>
              <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                {(["normal", "warmup", "failure", "drop"] as const).map((t) => <Chip key={t} label={{ normal: "Normal", warmup: "Warm-up", failure: "Failure", drop: "Drop" }[t]} selected={s.setType === t} onPress={() => patchSet(e.key, s.key, { setType: t })} />)}
              </View>
              {f.reps ? <>
                <Text variant="label" tone="secondary" weight="semibold">Sides</Text>
                <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                  <Chip label="Both together" selected={s.laterality === "bilateral"} onPress={() => patchSet(e.key, s.key, { laterality: "bilateral" })} />
                  <Chip label="One side at a time" selected={s.laterality === "unilateral"} onPress={() => patchSet(e.key, s.key, { laterality: "unilateral" })} />
                </View>
              </> : null}
              <View style={{ alignSelf: "flex-start" }}>
                <Button testID={`set-remove`} label="Remove set" kind="danger" icon={<Trash size={18} color={c.danger} />} onPress={() => { setOpen(null); patchEx(e.key, (x) => ({ ...x, sets: x.sets.filter((y) => y.key !== s.key) })); }} />
              </View>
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
          <Text variant="bodyStrong">{folderName ? "Weekly sets, whole folder" : "Weekly sets"}</Text>
          <Text variant="label" tone="secondary">{m.inBand} of {m.rows.length} muscles in 10-20{m.headsUps.length ? ` · ${m.headsUps.length} heads-up${m.headsUps.length === 1 ? "" : "s"}` : ""}</Text>
        </View>
        {open ? <CaretUp size={20} color={c.text2} /> : <CaretDown size={20} color={c.text2} />}
      </Pressable>
      {open ? (
        <View style={{ paddingHorizontal: 16, paddingBottom: 12, gap: 8 }}>
          {m.rows.map((r) => {
            const pct = Math.min(1, r.total / 20);
            const ok = r.total >= 10 && r.total <= 20;
            return (
              <View key={r.muscle} style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 28 }}>
                <Text variant="label" style={{ width: 108 }}>{r.label}</Text>
                <View style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: c.hover }}><View style={{ width: `${pct * 100}%`, height: 6, borderRadius: 3, backgroundColor: ok ? c.accent : c.field }} /></View>
                <Text variant="label" tone="secondary" style={{ width: 36, textAlign: "right", fontVariant: ["tabular-nums"] }}>{Math.round(r.total * 10) / 10}</Text>
              </View>
            );
          })}
          {m.headsUps.map((h, i) => <Text key={i} variant="caption" tone="attn">{plainWords(h.message)}</Text>)}
        </View>
      ) : null}
    </View>
  );
}

function ExMenu(p: {
  e: DEx; i: number; n: number; close: () => void; addWarmup: () => void; addNote: (() => void) | null; swap: () => void; setAll: () => void;
  lat: (l: Laterality) => void; machine: () => void; settings: () => void; move: (d: number) => void; reorderAll: () => void; remove: () => void;
}) {
  const { c } = useTheme();
  const done = (f: () => void) => () => { f(); p.close(); };
  const f = fieldsOf(p.e.type);
  const sides = p.e.sets.every((s) => s.laterality === "unilateral") ? "unilateral" : p.e.sets.every((s) => s.laterality === "bilateral") ? "bilateral" : null;
  return (
    <View style={{ gap: 4 }}>
      <MenuRow testID="menu-swap" label="Swap exercise" onPress={() => { p.close(); p.swap(); }} />
      <MenuRow testID="menu-warmup" label="Add warm-up set" onPress={done(p.addWarmup)} />
      {p.addNote ? <MenuRow testID="menu-note" label="Add note" onPress={done(p.addNote)} /> : null}
      {f.reps ? <>
        <MenuRow testID="menu-set-all" label="Set all sets…" sub="Reps and RIR for every set" onPress={done(p.setAll)} />
        <Text variant="label" tone="secondary" weight="semibold" style={{ marginTop: 8 }}>Sides in this routine</Text>
        <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
          <Chip label="Both together" selected={sides === "bilateral"} onPress={done(() => p.lat("bilateral"))} />
          <Chip label="One side at a time" selected={sides === "unilateral"} onPress={done(() => p.lat("unilateral"))} />
        </View>
      </> : null}
      {p.n > 1 ? <>
        {p.i > 0 ? <MenuRow testID="menu-up" label="Move up" icon={ArrowUp} onPress={() => p.move(-1)} /> : null}
        {p.i < p.n - 1 ? <MenuRow testID="menu-down" label="Move down" icon={ArrowDown} onPress={() => p.move(1)} /> : null}
        <MenuRow testID="menu-reorder" label="Reorder exercises" onPress={p.reorderAll} />
      </> : null}
      <MenuRow testID="menu-machine" label={p.e.machineId ? "Change machine" : "Attach machine"} value={p.e.machineName ?? undefined} sub="Saved to the exercise right away" onPress={p.machine} />
      <MenuRow testID="menu-settings" label="Exercise settings" sub="Opens the exercise page" onPress={p.settings} />
      <MenuRow testID="menu-remove" label="Remove exercise" danger icon={Trash} onPress={p.remove} />
    </View>
  );
}

/** One reps range and one RIR range for every working set, applied together. */
function SetAllSheet({ e, close, apply }: { e: DEx; close: () => void; apply: (f: (e: DEx) => DEx) => void }) {
  const first = e.sets.find((s) => s.setType !== "warmup") ?? e.sets[0];
  const [reps, setReps] = useState<[number, number]>([num(first?.reps ?? "") ?? 8, num(first?.repsMax ?? "") ?? num(first?.reps ?? "") ?? 12]);
  const [rir, setRir] = useState<[number, number]>([num(first?.rirMin ?? "") ?? 1, num(first?.rirMax ?? "") ?? 2]);
  const [top, setTop] = useState(false);
  const is = (a: [number, number], min: number, max: number) => a[0] === min && a[1] === max;
  const run = () => apply((x) => ({
    ...x,
    sets: x.sets.map((s, i) => {
      const r = { ...s, reps: String(reps[0]), repsMax: String(reps[1]) };
      if (s.setType === "warmup") return r;
      return top ? { ...r, rirMin: i === 0 ? "1" : "2", rirMax: i === 0 ? "1" : "3" } : { ...r, rirMin: String(rir[0]), rirMax: String(rir[1]) };
    }),
  }));
  return (
    <Sheet scroll visible onClose={close} title="Set all sets" footer={<Button testID="set-all-apply" label="Apply" full onPress={run} />}>
      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>{REP_PRESETS.map((r) => <Chip key={r.label} label={r.label} selected={is(reps, r.min, r.max)} onPress={() => setReps([r.min, r.max])} />)}</View>
      <RulerField testID="set-all-reps-from" label="Reps from" field="reps" value={reps[0]} onChange={(v) => { if (v != null) setReps([v, Math.max(v, reps[1])]); }} />
      <RulerField testID="set-all-reps-to" label="Reps to" field="reps" value={reps[1]} onChange={(v) => { if (v != null) setReps([Math.min(v, reps[0]), v]); }} />
      <Chip label="Heaviest set first: set 1 at RIR 1, the rest at RIR 2-3" selected={top} onPress={() => setTop(!top)} />
      {top ? null : <>
        <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>{RIR_PRESETS.map((r) => <Chip key={r.label} label={r.label} selected={is(rir, r.min, r.max)} onPress={() => setRir([r.min, r.max])} />)}</View>
        <RulerField testID="set-all-rir-from" label="RIR from" field="rir" value={rir[0]} onChange={(v) => { if (v != null) setRir([v, Math.max(v, rir[1])]); }} />
        <RulerField testID="set-all-rir-to" label="RIR to" field="rir" value={rir[1]} onChange={(v) => { if (v != null) setRir([Math.min(v, rir[0]), v]); }} />
      </>}
    </Sheet>
  );
}
