"use no memo";
import * as Haptics from "expo-haptics";
import { randomUUID } from "expo-crypto";
import { useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { useCall, type EngineError, type LoggedSet, type SessionBlockView, type SessionView, type SetLogResult } from "../../engine";
import { Logger, type FieldKey, type LoggerState, type LoggerValues } from "../logger";
import { loadDrafts, saveDrafts, type Draft, type Drafts } from "./draft";
import { compareToLast } from "./routineDiff";
import { Button, Sheet, TextField, TextScaleCap } from "../../ui";
import { baseValues, fieldsOf, groupSets, mToDist, nextSide, planRir, rirOf, setInput, valuesOfSet, validate, workDone, type WarmSet } from "./model";
import { mark, markLogStart } from "./perf";
import { blockUnit, kgToUnit } from "./units";
import { PREF, usePref } from "../settings/device-prefs";

export type Logged = { result: SetLogResult; setId: string; warm: boolean; side: "left" | "right" | null; text: string };

/**
 * Owns the unlogged values (draft), so dragging the ruler re-renders only this subtree, never the page.
 * Log mode: values = engine prefill + draft. Edit mode: values = the tapped set; Save = set.update.
 */
export function LoggerHost({ view, block, edit, warmHead, bottomInset, compact, onLogged, onSaved, onDeleted, onExitEdit, onTouch, onError, onMenu, apply, getRestSec, onNow, topSet }: {
  onNow: () => void; topSet: boolean;
  view: SessionView; block: SessionBlockView; edit: LoggedSet | null; warmHead: WarmSet | null; bottomInset: number; compact: boolean;
  onLogged: (l: Logged) => void; onSaved: () => void; onDeleted: (set: LoggedSet) => void; onExitEdit: () => void; onTouch: () => void;
  onError: (e: { message: string; retry: () => void } | null) => void; onMenu: (s: LoggedSet) => void;
  /** Use last time / voice: apply values to the unlogged slot (n changes = apply). */
  apply: { n: number; values: LoggerValues };
  getRestSec: () => number | null;
}) {
  const call = useCall();
  const [fresh, setFresh] = useState<SessionBlockView | null>(null);
  useEffect(() => { setFresh(null); }, [block]);
  const blk = fresh && fresh.id === block.id && fresh.sets.length >= block.sets.length ? fresh : block;

  const unit = blockUnit(blk, view.units.weight);
  const du = view.units.distance;
  const uni = blk.exercise.laterality === "unilateral";
  const [firstPref] = usePref(PREF.firstSide, "left");
  const firstSide = firstPref === "right" ? "right" : "left";
  const { side, setNo: sideNo } = edit ? { side: edit.side, setNo: edit.setNo } : warmHead ? { side: null, setNo: null } : nextSide(blk, uni, firstSide);
  const warm = edit ? edit.setType === "warmup" : !!warmHead;
  const fields = useMemo(() => fieldsOf(blk.exercise.exerciseType, warm), [blk.exercise.exerciseType, warm]);
  const setNo = edit ? edit.setNo : sideNo ?? blk.prefill.setNo;
  const key = `${blk.id}:${edit?.id ?? "log"}:${warmHead ? `w${warmHead.weightKg}` : setNo}:${side ?? ""}`;
  // Read fresh each render: correcting set 1 must reach the open set 2. What he typed himself is the draft, on top.
  const base = edit ? valuesOfSet(edit, unit, du) : baseValues(blk, unit, du, warmHead, side);

  const drafts = useRef<Drafts>(loadDrafts(view.session.id));
  const dkey = `${blk.id}:${setNo}:${side ?? ""}${warmHead ? ":w" : ""}`;
  const [slot, setSlot] = useState<{ key: string; v: Draft }>(() => ({ key, v: edit ? {} : drafts.current[dkey] ?? {} }));
  if (slot.key !== key) setSlot({ key, v: edit ? {} : drafts.current[dkey] ?? {} });
  const values: LoggerValues = { ...base, ...(slot.key === key ? slot.v : {}) };

  const [state, setState] = useState<LoggerState>("open");
  const [selected, setSelected] = useState<FieldKey>("weight");
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { setSelected(fields[0]!); setError(null); }, [blk.id, warm]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (edit) setState((s) => (s === "peek" ? "open" : s)); }, [edit?.id]);
  const applied = useRef(apply.n);
  useEffect(() => {
    if (apply.n === applied.current) return;
    applied.current = apply.n;
    const next = { ...(slot.key === key ? slot.v : {}), ...apply.values };
    setSlot({ key, v: next });
    if (!edit) { drafts.current = { ...drafts.current, [dkey]: next }; saveDrafts(view.session.id, drafts.current); }
    setState((s) => (s === "peek" ? "open" : s));
  }, [apply.n]); // eslint-disable-line react-hooks/exhaustive-deps

  const put = (f: FieldKey, v: number | null) => {
    onTouch();
    setError(null);
    const next = { ...(slot.key === key ? slot.v : {}), [f]: v };
    setSlot({ key, v: next });
    if (!edit) { drafts.current = { ...drafts.current, [dkey]: next }; saveDrafts(view.session.id, drafts.current); }
  };
  const [noteOpen, setNoteOpen] = useState(false);
  const note = (slot.key === key ? slot.v.note : undefined) ?? "";
  const putNote = (t: string) => {
    const next: Draft = { ...(slot.key === key ? slot.v : {}), note: t || undefined };
    if (!t) delete next.note;
    setSlot({ key, v: next });
    drafts.current = { ...drafts.current, [dkey]: next };
    saveDrafts(view.session.id, drafts.current);
  };
  const hasDraft = !edit && Object.keys(slot.key === key ? slot.v : {}).length > 0;
  const clearDraft = () => { const d = { ...drafts.current }; delete d[dkey]; drafts.current = d; saveDrafts(view.session.id, d); };

  const planned: [number | null, number | null] = (() => { const s = planRir(blk, workDone(blk)); if (!s) return [null, null]; const [a, z] = s.split("–").map(Number); return [a ?? null, z ?? a ?? null]; })();
  const sum = (v: LoggerValues) => `${v.weight != null ? `${v.weight} ${unit}` : ""}${v.reps != null ? `${v.weight != null ? " × " : ""}${v.reps}` : ""}`.trim() || "set";

  const log = () => {
    const t0 = performance.now();
    markLogStart();
    const err = validate(values, fields);
    if (err) { setError(err); setState((s) => (s === "peek" ? "open" : s)); Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning); return; }
    if (edit) { save(); return; }
    const id = randomUUID();
    const input = { ...setInput(values, fields, unit, du, { warm, side, plannedRir: planned }), restSec: warm ? null : getRestSec(), note: note.trim() || null };
    const attempt = () => {
      try {
        const res = call("set.log", { sessionExerciseId: blk.id, set: input, id, setNo });
        onError(null);
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        clearDraft();
        setFresh(res.block);
        setSlot({ key: "", v: {} });
        setState("peek");
        setSelected(fields[0]!);
        onLogged({ result: res, setId: id, warm, side, text: sum(values) });
        mark("log-to-state", performance.now() - t0);
      } catch (e) {
        const m = (e as EngineError)?.message ?? "Couldn't save the set.";
        onError({ message: `Set ${setNo + 1} not saved. ${m}`, retry: attempt });
      }
    };
    attempt();
  };
  const save = () => {
    if (!edit) return;
    try {
      const input = setInput(values, fields, unit, du, { warm, side: edit.side, plannedRir: [edit.plannedRirMin, edit.plannedRirMax] });
      call("set.update", { setId: edit.id, patch: { weightKg: input.weightKg, reps: input.reps, durationSec: input.durationSec, distanceM: input.distanceM, rir: input.rir, rirMin: input.rir, rirMax: input.rir } });
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      onSaved();
    } catch (e) { setError((e as EngineError)?.message ?? "Couldn't save the change."); }
  };

  const w = warm;
  const setLabel = edit ? `Edit set ${edit.setNo + 1}${edit.side ? ` · ${edit.side === "left" ? "L" : "R"}` : ""}` : w ? `Warm-up ${groupSets(blk.sets).filter((g) => g.warm).length + 1}` : `Set ${workDone(blk) + (side != null && side !== firstSide ? 0 : 1)}`;
  const rirP = (() => { const p = planRir(blk, workDone(blk)); return p ? p : null; })();
  const workNo = workDone(blk) + (side != null && side !== firstSide ? 0 : 1);
  const ghost = warm || edit ? null : blk.ghost[Math.max(0, Math.min(workNo - 1, blk.ghost.length - 1))] ?? null;
  const cmp = (cur: number | null | undefined, last: number | null | undefined, u: string) => compareToLast(cur ?? null, last ?? null, u);
  const compare = warm || edit ? undefined : {
    weight: cmp(values.weight, kgToUnit(ghost?.weightKg ?? null, unit), unit), reps: cmp(values.reps, ghost?.reps, ""),
    time: cmp(values.time, ghost?.durationSec, "s"), distance: cmp(values.distance, mToDist(ghost?.distanceM ?? null, du), du),
  };
  return (
    <>
    <TextScaleCap value={1.2}>
    <Logger
      setNumber={edit ? edit.setNo + 1 : workNo} topSet={topSet && !edit} note={edit ? edit.note ?? "" : note} compare={compare}
      onNow={onNow} onNote={() => (edit ? onMenu(edit) : setNoteOpen(true))}
      exercise={blk.exercise.name} setLabel={setLabel} side={side === "left" ? "Left" : side === "right" ? "Right" : undefined}
      kind={w ? "warmup" : fields.includes("time") && !fields.includes("reps") ? "timed" : fields.includes("distance") ? "distance" : "work"}
      fields={fields} values={values} unit={unit} distanceUnit={du} rirSource={edit ? null : blk.prefill.rirSource ?? null} rirPlan={rirP}
      mode={edit ? "edit" : "log"} state={state} selected={selected} error={error} draft={hasDraft}
      onState={(s) => { setState(s); if (s === "peek" && edit) onExitEdit(); }}
      onSelect={(f) => { onTouch(); setSelected(f); }}
      onAdjust={put}
      onRir={(n) => put("rir", n)}
      onLog={log}
      onMenu={edit ? () => onMenu(edit) : undefined}
      onDelete={edit ? () => onDeleted(edit) : undefined}
      bottomInset={bottomInset} compact={compact}
    />
    </TextScaleCap>
    <Sheet visible={noteOpen} onClose={() => setNoteOpen(false)} title={`Note for ${setLabel.toLowerCase()}`}>
      <View style={{ gap: 12 }}>
        <TextField testID="session-set-note-input" label="NOTE" value={note} onChangeText={putNote} autoFocus returnKeyType="done" onSubmitEditing={() => setNoteOpen(false)} />
        <Button testID="session-set-note-done" label="Done" kind="fern" full onPress={() => setNoteOpen(false)} />
      </View>
    </Sheet>
    </>
  );
}
void rirOf;
