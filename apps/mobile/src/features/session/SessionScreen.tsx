"use no memo";
import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import { DotsThree, Info, Plus } from "phosphor-react-native";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Alert, Pressable, ScrollView, View, useWindowDimensions } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import { runOnJS } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useCall, useEngine, type EngineError, type ExerciseListItem, type Id, type LoggedSet, type SessionBlockView, type SessionView } from "../../engine";
import { gutter, motion, radius, useTheme } from "../../theme";
import { Button, confirmDestructive, EmptyState, Sheet, NoteText, Skeleton, Text, TitleName, ToastHost, useToast } from "../../ui";
import { MachineAttachSheet } from "../machines/MachineAttach";
import { openSummary } from "../history/nav";
import { PREF, getPref, usePref } from "../settings/device-prefs";
import { DetailsSheet } from "./DetailsSheet";
import { ExerciseMenuSheet, MoreSettingsSheet, type ExerciseMenuAction } from "./ExerciseMenuSheet";
import { FinishSheet } from "./FinishSheet";
import { LoggerHost, type Logged } from "./LoggerHost";
import { OverviewSheet } from "./OverviewSheet";
import { PlateSheet } from "./PlateSheet";
import { RestSheet } from "./RestSheet";
import { SessionPicker } from "./SessionPicker";
import { SetMenuSheet } from "./SetMenuSheet";
import { SetupSheet } from "./SetupSheet";
import { VoicePicker } from "./VoicePicker";
import { WarmupSheet } from "./WarmupSheet";
import { clearDrafts, loadPausedAt, loadQueue, savePausedAt, saveQueue } from "./draft";
import { setsDone, spokenWeight, unqueueUndo, warmupsDone, warmupTarget } from "./logic";
import { avgRest, recordName, recordName as plainWords, rirValue, bestE1rmKg, groupSets, planRir, planText, rirText, keptText, setText, setTitle, extraAfterSwap, swappedAway, valuesOfSet, workDone, workSetTotal, type SetGroup, type WarmSet } from "./model";
import { mark, markRowVisible } from "./perf";
import { Clock, ErrorBar, LastTime, LoggedRow, MicButton, NextRow, NoteField, PrBar, RestBar, SetRow, SetupLine, SideBar, TopBar, UndoBar, type Chip } from "./parts";
import { cancelRestReminder, endWidgetPlan, scheduleRestReminder, useKeepAwakePref, useWidgetPlan } from "./surfaces";
import { blockUnit, fmtNum, kgToUnit, unitToKg } from "./units";
import { useSetupNote } from "./useSetupNote";
import { useVoiceLog } from "./useVoiceLog";
import { beatText, compareToLast, } from "./routineDiff";

const errMsg = (e: unknown) => (e as EngineError | undefined)?.message ?? "Something went wrong. Try again.";

export function SessionScreen({ id }: { id: Id }) {
  const { c } = useTheme();
  const router = useRouter();
  const t0 = useRef(performance.now()).current;
  const { data: view, error } = useEngine("session.get", { sessionId: id });
  const firstFrame = useRef(false);
  useEffect(() => { if (view && !firstFrame.current) { firstFrame.current = true; requestAnimationFrame(() => mark("open-to-first-frame", performance.now() - t0)); } }, [view]);
  if (error) return <Shell><EmptyState title="Couldn't open this workout" body={error.message} /><Button label="Back" kind="ghost" onPress={() => router.back()} /></Shell>;
  if (!id || view === null) return <Shell><EmptyState title="Workout not found" body="It may have been finished or deleted." action="Back to Today" onAction={() => (router.canGoBack() ? router.back() : router.replace("/"))} /></Shell>;
  if (!view) return <Shell><View style={{ padding: 20, gap: 12 }}><Skeleton height={60} /><Skeleton height={200} /></View></Shell>;
  return <Session key={id} view={view} />;
}

function Shell({ children }: { children: React.ReactNode }) {
  const { c } = useTheme();
  const { top } = useSafeAreaInsets();
  return <View testID="screen-session" style={{ flex: 1, backgroundColor: c.bg, paddingTop: top + 8 }}>{children}<ToastHost inline style={{ marginHorizontal: gutter, marginTop: 12 }} /></View>;
}

function Session({ view }: { view: SessionView }) {
  const { c } = useTheme();
  const router = useRouter();
  const call = useCall();
  const toast = useToast();
  const { top, bottom } = useSafeAreaInsets();
  const { height, fontScale } = useWindowDimensions();
  const big = fontScale > 1.3;
  const compact = height < 740;
  const sid = view.session.id;
  const blocks = view.blocks;
  const du = view.units.distance;

  const [idx, setIdx] = useState(() => Math.min(Math.max(view.resumeBlockIndex, 0), Math.max(0, blocks.length - 1)));
  const i = Math.min(idx, Math.max(0, blocks.length - 1));
  const block = blocks[i];
  const [editId, setEditId] = useState<Id | null>(null);
  const [sheet, setSheet] = useState<null | "menu" | "more" | "overview" | "setup" | "warmup" | "plates" | "rest" | "details" | "finish" | "machine" | "why">(null);
  const [setMenu, setSetMenu] = useState<LoggedSet | null>(null);
  const [picker, setPicker] = useState<null | "add" | "swap">(null);
  const [menuBlockId, setMenuBlockId] = useState<Id | null>(null);
  const [warmQ, setWarmQ] = useState<Record<Id, WarmSet[]>>(() => loadQueue(sid).warm);
  const [extra, setExtra] = useState<Record<Id, number>>(() => loadQueue(sid).extra);
  useEffect(() => saveQueue(sid, { warm: warmQ, extra }), [sid, warmQ, extra]);
  const rulerWeight = useRef<Record<Id, number | null>>({});
  const [sheetKg, setSheetKg] = useState<number | null>(null);
  const [apply, setApply] = useState<{ n: number; values: Record<string, number | null> }>({ n: 0, values: {} });
  const [restAt, setRestAt] = useState<number | null>(null);
  const restMeasured = useRef<number | null>(null);
  const [pr, setPr] = useState<string | null>(null);
  const [saveErr, setSaveErr] = useState<{ message: string; retry: () => void } | null>(null);
  const [undo, setUndo] = useState<{ message: string; run: () => void; logged: boolean } | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [pausedAt, setPausedAt] = useState<number | null>(() => loadPausedAt(sid));
  const [voicePick, setVoicePick] = useState<{ id: string; name: string }[] | null>(null);
  const [voiceVals, setVoiceVals] = useState<{ w: number | null; unit: "kg" | "lb"; unitExplicit: boolean; r: number | null } | null>(null);
  const [kbd, setKbd] = useState(false);

  const nSets = block?.sets.length ?? 0;
  useLayoutEffect(() => { markRowVisible(); }, [nSets]);
  const [firstPref] = usePref(PREF.firstSide, "left");
  const menuBlock = blocks.find((b) => b.id === menuBlockId) ?? block;
  const editing = useMemo(() => (block && editId ? block.sets.find((s) => s.id === editId) ?? null : null), [block, editId]);
  useEffect(() => { if (editId && !editing) setEditId(null); }, [editId, editing]);

  // surfaces
  useKeepAwakePref((getPref(PREF.keepAwake) ?? "0") === "1");
  useWidgetPlan(view, restAt);
  useEffect(() => () => { cancelRestReminder(); }, []);

  const setupNote = useSetupNote(block?.exercise.id ?? "");
  const routine = useEngine("routine.detail", { routineId: view.routine?.id ?? "" }).data;
  const routineNote = block?.routineExerciseId ? routine?.exercises.find((e) => e.id === block.routineExerciseId)?.note ?? null : null;

  const stopRest = useCallback(() => {
    setRestAt((r) => { if (r != null) restMeasured.current ??= Math.round((Date.now() - r) / 1000); return null; });
    cancelRestReminder();
  }, []);
  // Preparing the next set stops the rest that gets saved, not the bar or Undo: those stay until Log or Skip.
  const onTouch = useCallback(() => { setPr(null); if (restAt != null) restMeasured.current ??= Math.round((Date.now() - restAt) / 1000); }, [restAt]);
  const getRestSec = useCallback(() => { const m = restMeasured.current ?? (restAt != null ? Math.round((Date.now() - restAt) / 1000) : null); restMeasured.current = null; return m; }, [restAt]);

  const showUndo = (message: string, run: () => void, logged = false) => {
    if (undoTimer.current) clearTimeout(undoTimer.current);
    setUndo({ message, run, logged });
    undoTimer.current = setTimeout(() => setUndo(null), 5000);
  };
  useEffect(() => () => { if (undoTimer.current) clearTimeout(undoTimer.current); }, []);

  const go = (n: number) => { if (n < 0 || n >= blocks.length) return; Haptics.selectionAsync(); setIdx(n); setEditId(null); setPr(null); };
  const swipe = usePanGesture({
    activeOffsetX: [-36, 36], failOffsetY: [-18, 18],
    onDeactivate: (e) => { "worklet"; if (e.translationX < -70) runOnJS(go)(i + 1); else if (e.translationX > 70) runOnJS(go)(i - 1); },
  });

  const voice = useVoiceLog({
    unit: view.units.weight, blocks: blocks.map((b) => ({ id: b.id, name: b.exercise.name })),
    onMessage: (m) => toast(m),
    onMatch: (m) => {
      const said = { w: m.weightDisplay, unit: m.unit, unitExplicit: m.unitExplicit, r: m.reps };
      if (m.ambiguous) { setVoiceVals(said); setVoicePick(m.ambiguous); return; }
      applyVoice(m.blockId, said);
    },
  });
  function applyVoice(blockId: Id, said: NonNullable<typeof voiceVals>) {
    const n = blocks.findIndex((b) => b.id === blockId);
    const unit = n >= 0 ? blockUnit(blocks[n]!, view.units.weight) : view.units.weight;
    const w = spokenWeight({ weightDisplay: said.w, unit: said.unit, unitExplicit: said.unitExplicit }, unit);
    const r = said.r;
    if (n >= 0) { setIdx(n); setEditId(null); }
    setApply((a) => ({ n: a.n + 1, values: { ...(w != null ? { weight: w } : {}), ...(r != null ? { reps: r } : {}) } }));
    toast(`Heard ${w != null ? `${w} ${unit} × ` : ""}${r ?? "?"}. Check it, then Log.`);
  }

  const discard = () => {
    setSheet(null); // first, so an error toast is not hidden behind the sheet
    try { call("session.delete", { sessionId: sid }); } catch (e) { toast(errMsg(e)); return; }
    cancelRestReminder(); clearDrafts(sid); savePausedAt(sid, null); endWidgetPlan("Workout discarded");
    router.back();
  };

  const finish = () => {
    if (blocks.some((b) => b.sets.length)) { setSheet("finish"); return; }
    Alert.alert("Nothing logged yet", "Log a set before you finish. Discard workout is at the end of All exercises.", [
      { text: "Keep training", style: "cancel" },
      { text: "All exercises", onPress: () => setSheet("overview") },
    ]);
  };
  const togglePause = () => {
    try {
      if (pausedAt) { call("session.update", { sessionId: sid, patch: { pausedMs: view.session.pausedMs + (Date.now() - pausedAt) } }); setPausedAt(null); savePausedAt(sid, null); }
      else { setPausedAt(Date.now()); savePausedAt(sid, Date.now()); }
    } catch (e) { toast(errMsg(e)); }
  };
  const clock = <Clock startedAt={view.session.startedAt} past={view.finishNeedsEndedAt === true} pausedMs={view.session.pausedMs} pausedAt={pausedAt} onPress={() => setSheet("details")} />;

  if (!block) {
    return (
      <Shell>
        <TopBar clock={clock} position={null} onClose={() => router.back()} onOverview={() => setSheet("overview")} onFinish={finish} />
        <EmptyState title="No exercises yet" body="Add your first exercise to start logging." />
        <View style={{ alignItems: "center" }}><Button testID="session-add-exercise" label="Add exercise" kind="fern" style={{ alignSelf: "center" }} icon={<Plus size={20} color={c.onAccent} />} onPress={() => setPicker("add")} /></View>
        <Chrome {...{ view, picker, setPicker, sheet, setSheet, call, toast, blocks, setIdx }} paused={!!pausedAt} onTogglePause={togglePause} onDiscard={discard} />
      </Shell>
    );
  }

  const unit = blockUnit(block, view.units.weight);
  const uni = block.exercise.laterality === "unilateral";
  const groups = groupSets(block.sets);
  const warmQueue = warmQ[block.id] ?? [];
  const warmHead = editing ? null : warmQueue[0] ?? null;
  const logged = workDone(block);
  const total = workSetTotal(block, extra[block.id] ?? 0);
  const lastWork = groups.filter((g) => !g.warm).at(-1);
  const first: "left" | "right" = firstPref === "right" ? "right" : "left";
  const other = first === "left" ? "right" : "left";
  const half = !!lastWork && lastWork.sets.length === 1 && lastWork.sets[0]!.side === first && uni;
  // One side in: the set is still the current one until the other side is logged.
  const done = half ? logged - 1 : logged;
  const allDone = done >= total && warmQueue.length === 0;
  const ghost = block.ghost[Math.min(done, Math.max(0, block.ghost.length - 1))];
  const plan = planText(block, done);
  const planned = planRir(block, done);
  const why = !!(block.prescription || block.nudge);
  const goal = [plan, planned ? `RIR ${planned}` : null, block.snapshot.plannedFirstSetMax && done === 0 ? "heaviest set first" : null, block.supersetGroup != null ? "superset" : null].filter(Boolean).join(" · ") || (why ? "Coach note" : null);

  // chips
  const chips: Chip[] = [];
  let wn = 0;
  groups.forEach((g, gi) => {
    const first = g.sets[0]!;
    if (!g.warm) wn += 1;
    if (half && g === lastWork) { wn -= 1; return; }
    chips.push({ key: `g${gi}`, label: g.warm ? "W" : String(wn), state: g.sets.some((s) => s.id === editId) ? "now" : g.warm ? "warm-done" : "done", onPress: () => { setEditId(first.id); } });
  });
  const pending = warmQueue.map((w, k) => ({ w, k }));
  pending.forEach(({ k }) => chips.push({ key: `w${k}`, label: "W", state: k === 0 && !editing ? "now" : "warm", onPress: k === 0 ? () => setEditId(null) : undefined }));
  let nxt = wn;
  if (!warmHead && !allDone) { nxt += 1; chips.push({ key: "now", label: String(nxt), state: editing ? "planned" : "now", onPress: () => setEditId(null) }); }
  for (let k = nxt + 1; k <= total; k++) chips.push({ key: `p${k}`, label: String(k), state: "planned" });

  const added = extra[block.id] ?? 0;
  const removable = editing ? null : warmHead ? "warm-up" : added > 0 && total > logged && !half ? "added set" : null;
  const removeQueued = () => {
    if (warmHead) setWarmQ((q) => ({ ...q, [block.id]: (q[block.id] ?? []).slice(1) }));
    else setExtra((x) => ({ ...x, [block.id]: Math.max(0, total - 1 - (block.prefill.of ?? 0)) }));
  };

  const lastText = ghost ? setText({ no: 0, warm: false, sets: [{ ...({} as LoggedSet), weightKg: ghost.weightKg, reps: ghost.reps, durationSec: ghost.durationSec ?? null, distanceM: ghost.distanceM ?? null, side: null, setType: "normal" } as LoggedSet] } as SetGroup, unit, du, block.exercise.exerciseType) + (ghost.rir != null ? ` · ${rirValue(ghost.rir)}` : "") : null;
  const useLast = () => { if (!ghost) return; const v = valuesOfSet(ghost, unit, du); setApply((a) => ({ n: a.n + 1, values: { weight: v.weight ?? null, reps: v.reps ?? null, time: v.time ?? null, distance: v.distance ?? null, rir: v.rir ?? null } })); };

  const onLogged = (l: Logged) => {
    setEditId(null);
    const set = l.result.set;
    const removed = l.warm ? warmQueue[0] : undefined;
    if (l.warm) setWarmQ((q) => ({ ...q, [block.id]: (q[block.id] ?? []).slice(1) }));
    setRestAt(null); restMeasured.current = null; cancelRestReminder(); // this set ends the rest
    const ends = !l.warm && !(uni && l.side === first);
    // no rest clock while typing in a workout from an earlier day
    if (ends && !view.finishNeedsEndedAt && block.exercise.exerciseType.includes("reps")) { setRestAt(Date.now()); scheduleRestReminder(block.exercise.name, block.restSec); }
    if (l.result.pr.length && !l.warm && view.liveRecords && (getPref(PREF.livePrBanner) ?? "1") !== "0") {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setPr(l.result.pr.map((r) => recordName(r.label)).join("\n"));
    } else setPr(null);
    showUndo(`${setTitle(l.result.block, set)}${l.side ? ` ${l.side}` : ""} logged`, () => { try { call("set.delete", { setId: l.setId }); stopRest(); setPr(null); if (l.warm) setWarmQ((q) => ({ ...q, [block.id]: unqueueUndo(q[block.id] ?? [], removed) })); setUndo(null); } catch (e) { toast(errMsg(e)); } }, true);
    if (ends && block.supersetGroup != null && (getPref(PREF.smartSupersetScroll) ?? "1") !== "0") {
      const n = blocks.length;
      for (let k = 1; k < n; k++) { const j = (i + k) % n; if (blocks[j]!.supersetGroup === block.supersetGroup && !swappedAway(blocks, j)) { setIdx(j); break; } }
    }
  };
  const deleteSet = (s: LoggedSet) => {
    try {
      call("set.delete", { setId: s.id });
      setEditId(null);
      showUndo(`${setTitle(block, s)} deleted`, () => { try { call("set.restore", { setId: s.id }); setUndo(null); } catch (e) { toast(errMsg(e)); } });
    } catch (e) { toast(errMsg(e)); }
  };

  /** iOS wedges when one Modal opens while another is still animating out: close first, open after sheetOut. */
  const swapSheet = (next: NonNullable<typeof sheet>) => { setSheet(null); setTimeout(() => setSheet(next), motion.sheetOut + 80); };

  const action = (k: ExerciseMenuAction) => {
    const b = menuBlock;
    const close = () => setSheet(null);
    try {
      switch (k) {
        case "setup": swapSheet("setup"); return;
        case "machine": swapSheet("machine"); return;
        case "warmup": case "plates": {
          // what is on the ruler for that exercise; last time's weight if it has not been on screen
          const onRuler = rulerWeight.current[b.id];
          setSheetKg(onRuler !== undefined ? unitToKg(onRuler, blockUnit(b, view.units.weight)) : b.prefill.weightKg ?? b.ghost[0]?.weightKg ?? null);
          swapSheet(k); return;
        }
        case "rest": swapSheet("rest"); return;
        case "more": swapSheet("more"); return;
        case "swap": setPicker("swap"); close(); return;
        case "later": { const ids = blocks.map((x) => x.id).filter((x) => x !== b.id).concat(b.id); call("session.reorderBlocks", { sessionId: sid, ids }); close(); setIdx(Math.min(i, blocks.length - 1)); return; }
        case "history": close(); router.push(`/exercises/${b.exercise.id}` as never); return;
        case "remove": {
          // the sheet stays open under the question: one shown while the sheet closes goes away with it. removeBlock closes it
          const n = setsDone(b) + warmupsDone(b);
          confirmDestructive({ title: `Remove ${b.exercise.name}?`, message: n ? `${n} logged ${n === 1 ? "set" : "sets"} will be deleted.` : undefined, action: "Remove exercise", onConfirm: () => removeBlock(b.id) });
          return;
        }
      }
    } catch (e) { toast(errMsg(e)); }
  };
  const removeBlock = (bid: Id) => { try { call("session.deleteBlock", { sessionExerciseId: bid }); setSheet(null); setIdx((n) => Math.max(0, Math.min(n, blocks.length - 2))); } catch (e) { toast(errMsg(e)); } };
  const addBlock = (e: ExerciseListItem) => {
    try {
      if (picker === "swap") swapTo(menuBlock, e.id);
      else { call("session.addExercise", { sessionId: sid, exerciseId: e.id }); setIdx(blocks.length); }
      setPicker(null); setEditId(null);
    } catch (er) { toast(errMsg(er)); }
  };
  const swapTo = (b: SessionBlockView, exerciseId: Id) => {
    const at = blocks.findIndex((x) => x.id === b.id);
    const was = { warm: warmQ[b.id] ?? [], extra: extra[b.id] ?? 0, load: b.snapshot.plannedLoadKg };
    const r = call("session.swapExercise", { sessionExerciseId: b.id, exerciseId });
    const kept = r.keptSets + r.keptWarmups > 0;
    setPr(null); // the record was the old lift's
    if (!kept && r.sessionExerciseId !== b.id) { // swapped back before a set was logged: the two are one again
      const n = blocks.findIndex((x) => x.id === r.sessionExerciseId);
      setExtra((x) => ({ ...x, [r.sessionExerciseId]: was.extra }));
      if (n >= 0) { setIdx(n); toast(`Back to ${blocks[n]!.exercise.name}`); }
      return;
    }
    // the queued warm-ups were worked out from the old lift's weight
    setWarmQ((q) => ({ ...q, [b.id]: [] }));
    if (kept) {
      setExtra((x) => ({ ...x, [b.id]: 0, [r.sessionExerciseId]: extraAfterSwap(b, was.extra) }));
      setIdx(at + 1);
    }
    showUndo(kept ? keptText(b.exercise.name, r.keptSets, r.keptWarmups) : `${b.exercise.name} swapped`, () => {
      try {
        const back = call("session.swapExercise", { sessionExerciseId: r.sessionExerciseId, exerciseId: b.exercise.id, ...(kept ? { into: b.id } : {}) });
        if (!kept) call("session.updateBlock", { sessionExerciseId: back.sessionExerciseId, patch: { plannedLoadKg: was.load } });
        setWarmQ((q) => ({ ...q, [b.id]: was.warm })); setExtra((x) => ({ ...x, [b.id]: was.extra }));
        if (kept) setIdx(at);
        setUndo(null);
      } catch (e) { toast(errMsg(e)); }
    });
  };
  const attachMachine = (m: { id: Id } | null) => {
    try {
      try { call("exercise.update", { id: menuBlock.exercise.id, patch: { machineId: m?.id ?? null } }); }
      catch (e) { if ((e as EngineError).code !== "READONLY_ROW") throw e; call("exercise.fork", { id: menuBlock.exercise.id, patch: { machineId: m?.id ?? null }, sessionExerciseId: menuBlock.id }); }
      setSheet(null);
    } catch (e) { toast(errMsg(e)); }
  };
  const setSides = (perSide: boolean) => {
    const b = menuBlock;
    const patch = { laterality: perSide ? "unilateral" : "bilateral" };
    try {
      // Built-in exercises are read-only: edit a private copy, like setup notes and machines do.
      try { call("exercise.update", { id: b.exercise.id, patch }); }
      catch (e) { if ((e as EngineError).code !== "READONLY_ROW") throw e; call("exercise.fork", { id: b.exercise.id, patch, sessionExerciseId: b.id }); }
    } catch (e) { setSheet(null); toast(errMsg(e)); }
  };
  const setUnit = (unit: "lb" | "kg") => { try { call("exercise.setUnit", { exerciseId: menuBlock.exercise.id, unit }); } catch (e) { setSheet(null); toast(errMsg(e)); } };
  const setSuperset = (on: boolean) => {
    const b = menuBlock;
    const nx = blocks[blocks.findIndex((x) => x.id === b.id) + 1];
    try {
      if (!on) call("session.updateBlock", { sessionExerciseId: b.id, patch: { supersetGroup: null } });
      else if (nx) { const g = Math.max(0, ...blocks.map((x) => x.supersetGroup ?? 0)) + 1; call("session.updateBlock", { sessionExerciseId: b.id, patch: { supersetGroup: g } }); call("session.updateBlock", { sessionExerciseId: nx.id, patch: { supersetGroup: g } }); }
      else { setSheet(null); toast("No exercise after this one to pair with."); }
    } catch (e) { setSheet(null); toast(errMsg(e)); }
  };
  const warmApply = (sets: WarmSet[]) => {
    const to = warmupTarget(menuBlock.id, block.id);
    setWarmQ((q) => ({ ...q, [to]: sets })); setSheet(null); setEditId(null);
    const n = blocks.findIndex((b) => b.id === to);
    if (n >= 0) setIdx(n);
  };

  const stats = (() => {
    if (!logged) return null;
    const e = bestE1rmKg(block);
    const ar = avgRest(block);
    return [logged >= 1 && block.nudge ? plainWords(block.nudge) : null, e ? `Estimated max ${fmtNum(kgToUnit(e, unit))} ${unit}` : null, ar ? `Average rest ${Math.floor(ar / 60)}:${String(ar % 60).padStart(2, "0")}` : null].filter(Boolean).join(" · ") || null;
  })();

  const lastG = groups.filter((g) => !g.warm).at(-1);
  const gh = block.ghost[Math.max(0, Math.min(done - 1, block.ghost.length - 1))];
  const beat = (() => {
    const s = lastG?.sets[lastG.sets.length - 1];
    if (!s || !gh) return null;
    const w = compareToLast(s.weightKg != null ? kgToUnit(s.weightKg, unit) : null, gh.weightKg != null ? kgToUnit(gh.weightKg, unit) : null, unit);
    const r = compareToLast(s.reps, gh.reps ?? null, "");
    return beatText([w, r]);
  })();
  const leftG = groups.find((g) => editing && g.sets.some((s) => s.id === editId)) ?? groups.filter((g) => !g.warm).at(-1);
  const sideNow: "left" | "right" = editing ? (editing.side === "right" ? "right" : "left") : half ? other : first;
  const sideSum = (side: "left" | "right") => { const g = leftG && (leftG.sets.length > 1 || leftG.sets[0]!.side) && (editing || !(side === other && half)) ? leftG : null; const s = g?.sets.find((x) => x.side === side); return s ? `${fmtNum(kgToUnit(s.weightKg, unit))} × ${s.reps ?? "–"}` : null; };

  return (
    <View testID="screen-session" style={{ flex: 1, backgroundColor: c.bg, paddingTop: top }}>
      <TopBar clock={clock}
        position={`${i + 1} of ${blocks.length}`} onClose={() => router.back()} onOverview={() => setSheet("overview")} onFinish={finish} />

      <GestureDetector gesture={swipe}>
        <View style={{ flex: 1 }} collapsable={false}>
          <View style={{ paddingHorizontal: gutter, paddingTop: compact ? 12 : 20, paddingBottom: 12, gap: 8 }}>
            <TitleName testID="session-exercise-title" lines={big ? 5 : 3}>{block.exercise.name}</TitleName>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              {goal ? (
                <Pressable testID="session-goal" accessibilityRole="button" accessibilityLabel={`${goal}. Why this goal`} disabled={!why} onPress={() => setSheet("why")} style={{ flex: 1, minHeight: 44, flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <Text variant="label" tone="secondary" style={{ flexShrink: 1 }}>{goal}</Text>
                  {why ? <Info size={18} color={c.text2} /> : null}
                </Pressable>
              ) : <View style={{ flex: 1 }} />}
              <MicButton listening={voice.listening} onPress={() => (voice.listening ? voice.stop() : voice.start())} />
              <Pressable testID="session-menu" accessibilityRole="button" accessibilityLabel={`Options for ${block.exercise.name}`} onPress={() => { setMenuBlockId(block.id); setSheet("menu"); }} style={({ pressed }) => ({ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, borderRadius: radius.sm, backgroundColor: pressed ? c.active : c.secondary })}>
                <DotsThree size={24} color={c.text} weight="bold" /><Text variant="label" maxFontSizeMultiplier={1.3}>Options</Text>
              </Pressable>
            </View>
            {setupNote ? <SetupLine text={setupNote} onPress={() => { setMenuBlockId(block.id); setSheet("setup"); }} /> : null}
          </View>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: gutter, paddingBottom: 16, gap: 12 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {pr ? <PrBar key={pr} detail={pr} onClose={() => setPr(null)} /> : null}
            {saveErr ? <ErrorBar text={saveErr.message} onRetry={saveErr.retry} /> : null}
            <SetRow chips={chips} onAdd={() => setExtra((x) => ({ ...x, [block.id]: Math.max(x[block.id] ?? 0, logged - (block.prefill.of ?? 0)) + 1 }))} />
            {removable ? <Button testID="session-remove-queued" label={removable === "warm-up" ? "Remove this warm-up" : "Remove added set"} kind="ghost" onPress={removeQueued} /> : null}
            {uni && !warmHead ? <SideBar left={half || editing ? sideSum("left") : null} right={half || editing ? sideSum("right") : null} now={sideNow} first={first} onLeft={() => leftG && setEditId(leftG.sets.find((s) => s.side === "left")?.id ?? null)} onRight={() => { const r = leftG?.sets.find((s) => s.side === "right"); if (r) setEditId(r.id); }} /> : null}
            {warmHead ? <LastTime label="Plan" plan text={`${fmtNum(kgToUnit(warmHead.weightKg, unit))} ${unit} × ${warmHead.reps}`} onUse={null} /> : lastText ? <LastTime label="Last time" text={lastText} onUse={editing ? null : useLast} /> : <LastTime label="Last time" text="Nothing logged yet" onUse={null} />}
            {groups.map((g, gi) => { const first = g.sets[0]!; const n = g.warm ? 0 : groups.slice(0, gi + 1).filter((x) => !x.warm).length; return <LoggedRow key={first.id} n={n} g={g} text={setText(g, unit, du, block.exercise.exerciseType)} rir={rirText(g)} beat={g === lastG ? beat : null} selected={g.sets.some((s) => s.id === editId)} onPress={() => setEditId(first.id)} onDelete={() => deleteSet(first)} />; })}
            {stats ? <Text variant="label" tone="secondary" weight="regular">{stats}</Text> : null}
            {routineNote ? <NoteText variant="label" weight="regular">{`Routine note: ${routineNote}`}</NoteText> : null}
            {block.lastNote && !block.note ? <NoteText variant="label" weight="regular">{`Last note: ${block.lastNote}`}</NoteText> : null}
            <NoteField value={block.note ?? ""} placeholder="Add a note for this exercise" onFocus={() => setKbd(true)} onBlur={() => setKbd(false)}
              onSave={(v) => { try { call("session.updateBlock", { sessionExerciseId: block.id, patch: { note: v.trim() || null } }); } catch (e) { toast(errMsg(e)); } }} />
            {allDone && blocks[i + 1] ? <NextRow name={blocks[i + 1]!.exercise.name} onPress={() => go(i + 1)} /> : null}
            {allDone && !blocks[i + 1] ? <Button testID="session-finish-inline" label="Finish workout" kind="fern" onPress={finish} /> : null}
            {!blocks[i + 1] ? <Button testID="session-add-exercise-inline" label="Add exercise" kind="ghost" icon={<Plus size={20} color={c.text} />} onPress={() => setPicker("add")} /> : null}
          </ScrollView>
          <ToastHost inline style={{ marginHorizontal: gutter, marginBottom: 8 }} />
          {restAt != null ? <View style={{ paddingHorizontal: gutter, paddingVertical: 8 }}><RestBar startedAt={restAt} onSkip={stopRest} onUndo={undo?.logged ? undo.run : null} /></View> : null}
          {undo && !(undo.logged && restAt != null) ? <View style={{ paddingHorizontal: gutter, paddingBottom: 8 }}><UndoBar message={undo.message} onUndo={undo.run} /></View> : null}
        </View>
      </GestureDetector>

      {kbd ? null : (
        <LoggerHost view={view} block={block} edit={editing} warmHead={warmHead} bottomInset={bottom} compact={compact}
          onLogged={onLogged} onSaved={() => setEditId(null)} onDeleted={deleteSet} onExitEdit={() => setEditId(null)} onTouch={onTouch}
          onError={setSaveErr} onMenu={(s) => setSetMenu(s)} apply={apply} getRestSec={getRestSec} extra={allDone} onWeight={(bid, w) => { rulerWeight.current[bid] = w; }} />
      )}

      <ExerciseMenuSheet visible={sheet === "menu"} block={menuBlock} onClose={() => setSheet(null)} onAction={action} />
      <MoreSettingsSheet visible={sheet === "more"} block={menuBlock} view={view} onClose={() => setSheet(null)} onSides={setSides} onUnit={setUnit} onSuperset={setSuperset} />
      <SetupSheet visible={sheet === "setup"} block={menuBlock} onClose={() => setSheet(null)} />
      <WarmupSheet visible={sheet === "warmup"} startKg={sheetKg} queued={(warmQ[menuBlock.id] ?? []).length} unit={blockUnit(menuBlock, view.units.weight)} onClose={() => setSheet(null)} onApply={warmApply} />
      <PlateSheet visible={sheet === "plates"} view={view} weightKg={sheetKg} unit={blockUnit(menuBlock, view.units.weight)} onClose={() => setSheet(null)} />
      <RestSheet visible={sheet === "rest"} block={menuBlock} onClose={() => setSheet(null)} />
      <MachineAttachSheet visible={sheet === "machine"} title="Machine" currentId={menuBlock.exercise.machineId} onClose={() => setSheet(null)} onAttach={attachMachine} />
      <SetMenuSheet visible={!!setMenu} set={setMenu} block={block} view={view} onClose={() => setSetMenu(null)} />
      <DetailsSheet visible={sheet === "details"} view={view} paused={!!pausedAt} onTogglePause={togglePause} onClose={() => setSheet(null)} />
      <OverviewSheet visible={sheet === "overview"} view={view} currentIndex={i} onClose={() => setSheet(null)} onJump={(n) => go(n)} onAdd={() => { setSheet(null); setPicker("add"); }} onBlockMenu={(bid) => { setMenuBlockId(bid); swapSheet("menu"); }} onDiscard={discard} />
      <FinishSheet visible={sheet === "finish"} view={view} onClose={() => setSheet(null)}
        onSaved={(sessionId) => { cancelRestReminder(); clearDrafts(sid); savePausedAt(sid, null); endWidgetPlan(); setSheet(null); openSummary(router, sessionId); }} />
      <SessionPicker visible={picker != null} title={picker === "swap" ? `Swap ${menuBlock.exercise.name}` : "Add exercise"} onClose={() => setPicker(null)} onPick={addBlock}
        onCreate={(name) => { try { const ex = call("exercise.create", { input: { name } }); addBlock({ id: ex.id } as ExerciseListItem); } catch (e) { toast(errMsg(e)); } }} />
      <Sheet visible={sheet === "why"} onClose={() => setSheet(null)} title="Why this goal">
        <Text>{block.prescription ? plainWords(block.prescription) : "Your plan for this exercise."}</Text>
        {block.nudge ? <Text tone="secondary">{plainWords(block.nudge)}</Text> : null}
      </Sheet>
      {voicePick ? <VoicePicker options={voicePick} onClose={() => setVoicePick(null)} onPick={(bid) => { setVoicePick(null); if (voiceVals) applyVoice(bid, voiceVals); }} /> : null}
    </View>
  );
}
/** Sheets shared by the empty state. */
function Chrome({ view, picker, setPicker, sheet, setSheet, call, toast, blocks, setIdx, paused, onTogglePause, onDiscard }: { paused: boolean; onTogglePause: () => void; onDiscard: () => void; view: SessionView; picker: null | "add" | "swap"; setPicker: (p: null | "add" | "swap") => void; sheet: string | null; setSheet: (s: null | "details" | "overview") => void; call: ReturnType<typeof useCall>; toast: (m: string) => void; blocks: SessionBlockView[]; setIdx: (n: number) => void }) {
  return (
    <>
      <SessionPicker visible={picker != null} title="Add exercise" onClose={() => setPicker(null)} onPick={(e) => { try { call("session.addExercise", { sessionId: view.session.id, exerciseId: e.id }); setIdx(blocks.length); setPicker(null); } catch (er) { toast(errMsg(er)); } }}
        onCreate={(name) => { try { const ex = call("exercise.create", { input: { name } }); call("session.addExercise", { sessionId: view.session.id, exerciseId: ex.id }); setPicker(null); } catch (er) { toast(errMsg(er)); } }} />
      <OverviewSheet visible={sheet === "overview"} view={view} currentIndex={0} onClose={() => setSheet(null)} onJump={() => {}} onAdd={() => { setSheet(null); setPicker("add"); }} onBlockMenu={() => {}} onDiscard={onDiscard} />
      <DetailsSheet visible={sheet === "details"} view={view} paused={paused} onTogglePause={onTogglePause} onClose={() => setSheet(null)} />
    </>
  );
}
