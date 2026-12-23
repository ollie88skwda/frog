"use no memo";
import { useRouter } from "expo-router";
import { CaretDown, CaretUp, DotsThree } from "phosphor-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { useCall, useEngine, type NewRoutineInput, type RoutineDetail, type SwapOption, type TrainerExercise, type TrainerRoutine } from "../../engine";
import { useTheme } from "../../theme";
import { Button, confirmDestructive, EmptyState, IconButton, ListName, MenuRow, NavGroup, NavItem, Page, Sheet, Text, useToast } from "../../ui";
import { count } from "../history/format";
import { fmtWeight, useWeightUnit } from "./format";
import { Block, Pill, useAttempt } from "./parts";
import { ProgramSettingsSheet } from "./ProgramSettings";
import { useStartFromPlan } from "./start";

const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const STATUS = { progressing: "Going up", maintaining: "Holding", no_data: "Too early" } as const;

/** The routine as it is now, ready to send back to `routine.update` (a change, or its undo). */
function inputOf(d: RoutineDetail): NewRoutineInput {
  return {
    name: d.routine.name, folderId: d.routine.folderId, description: d.routine.description,
    exercises: d.exercises.map((e, i) => ({
      exerciseId: e.exerciseId, orderIndex: i, supersetGroup: e.supersetGroup, restSec: e.restSec, note: e.note, repClass: e.repClass,
      sets: e.sets.map((s) => ({ setNo: s.setNo, setType: s.setType, targetWeightKg: s.targetWeightKg, targetReps: s.targetReps, targetRepsMax: s.targetRepsMax, targetDurationSec: s.targetDurationSec, targetDistanceM: s.targetDistanceM, targetRirMin: s.targetRirMin, targetRirMax: s.targetRirMax, laterality: s.laterality })),
    })),
  };
}

type Replace = { routineId: string; ex: TrainerExercise; keep: boolean; alts: SwapOption[] };
type Raise = { routineId: string; name: string; rows: string[] };

/** My program: the next workout, the others, the schedule. Settings, editing, changing and removing live in the header menu. */
export function TrainerScreen() {
  const router = useRouter();
  const call = useCall();
  const toast = useToast();
  const attempt = useAttempt();
  const start = useStartFromPlan();
  const u = useWeightUnit();
  const t = useEngine("trainer.get", {}).data;
  const [menu, setMenu] = useState(false);
  const [settings, setSettings] = useState(false);
  const [replace, setReplace] = useState<Replace | null>(null);
  const [raise, setRaise] = useState<Raise | null>(null);
  const p = t?.program ?? null;
  const routines: TrainerRoutine[] = t?.routines ?? [];
  const next = t?.next ? routines.find((r) => r.routineId === t.next!.routineId) ?? null : null;
  const others = routines.filter((r) => r.routineId !== next?.routineId);
  // Only a program the builder made has answers to rebuild from.
  const built = !!(p?.config as { answers?: unknown } | null)?.answers;

  const previewRaise = (r: TrainerRoutine) => {
    const d = attempt(() => call("routine.detail", { routineId: r.routineId }), "Couldn't read the routine.");
    if (!d) return;
    const rows: string[] = [];
    for (const e of r.exercises.filter((x) => x.advance)) {
      const sets = d.exercises.find((x) => x.id === e.routineExerciseId)?.sets ?? [];
      sets.forEach((s, i) => {
        const to = e.nextWeightKg[i];
        if (to != null && to !== s.targetWeightKg) rows.push(`${e.name}, ${s.setType === "warmup" ? "warm-up" : `set ${sets.slice(0, i + 1).filter((x) => x.setType !== "warmup").length}`}: ${s.targetWeightKg == null ? "none" : fmtWeight(s.targetWeightKg, u)} → ${fmtWeight(to, u)}`);
      });
    }
    if (rows.length) setRaise({ routineId: r.routineId, name: r.name, rows });
    else toast("Nothing to change yet");
  };
  const applyRaise = () => {
    const r = raise; setRaise(null);
    if (!r) return;
    const res = attempt(() => call("trainer.applyProgression", { routineId: r.routineId }), "Couldn't update.");
    if (res) toast(`Updated ${count(res.changed, "set")} in ${r.name}`);
  };
  const openReplace = (routineId: string, ex: TrainerExercise, keep = false) =>
    setReplace({ routineId, ex, keep, alts: attempt(() => call("trainer.alternatives", { routineExerciseId: ex.routineExerciseId })) ?? [] });
  const doReplace = (o: SwapOption) => {
    const r = replace; setReplace(null);
    if (!r) return;
    const undo = attempt(() => {
      const d = call("routine.detail", { routineId: r.routineId });
      if (!d) throw new Error("Routine not found.");
      const before = inputOf(d);
      call("routine.update", {
        routineId: r.routineId,
        input: {
          ...before,
          // another exercise's weight says nothing about this one
          exercises: before.exercises.map((e, i) => (d.exercises[i]!.id !== r.ex.routineExerciseId ? e : { ...e, exerciseId: o.exerciseId, sets: e.sets.map((s) => ({ ...s, targetWeightKg: null })) })),
        },
      });
      return () => void attempt(() => call("routine.update", { routineId: r.routineId, input: before }), "Couldn't undo.");
    }, "Couldn't replace.");
    if (undo) toast(`Replaced with ${o.name}`, undo);
  };
  const exclude = (routineId: string, ex: TrainerExercise) => {
    if (!attempt(() => { call("exercise.setExcluded", { exerciseId: ex.exerciseId, excluded: true }); return true; }, "Couldn't save that.")) return;
    toast("Frog won't suggest it again", () => { setReplace(null); attempt(() => call("exercise.setExcluded", { exerciseId: ex.exerciseId, excluded: false })); });
    openReplace(routineId, ex, true);
  };
  const remove = () => confirmDestructive({
    title: "Remove this program?", message: "Your routines stay. Only the program is removed.", action: "Remove program",
    onConfirm: () => { setMenu(false); if (p && attempt(() => { call("program.delete", { programId: p.id }); return true; }, "Couldn't remove it.")) { toast("Program removed"); router.back(); } },
  });

  const card = (r: TrainerRoutine, primary: boolean) => (
    <RoutineCard key={r.routineId} r={r} primary={primary} onOpen={() => router.push(`/routines/${r.routineId}`)} onStart={() => start(r.routineId)}
      onRaise={() => previewRaise(r)} onReplace={(ex) => openReplace(r.routineId, ex)} onExclude={(ex) => exclude(r.routineId, ex)} />
  );

  return (
    <Page fallback="/plan" testID="screen-trainer" title="My program" right={p ? <IconButton testID="trainer-menu" icon={DotsThree} label="More options for My program" onPress={() => setMenu(true)} /> : undefined}>
      {!p || !t ? (
        <EmptyState title="No program yet" body="Build one and Frog plans your next workout." action="Build my program" onAction={() => router.push("/programs/build")} />
      ) : (
        <>
          <Text variant="heading">{t.folder?.name ?? "Your program"}</Text>
          {next ? card(next, true) : <Text tone="secondary">No workout queued.</Text>}
          {others.length ? <Text variant="heading">Other workouts</Text> : null}
          {others.map((r) => card(r, false))}
          {t.schedule.length ? (
            <>
              <Text variant="heading">Schedule</Text>
              {t.schedule.map((s) => (
                <View key={s.weekday} style={{ flexDirection: "row", gap: 12, minHeight: 44, alignItems: "center" }}>
                  <Text variant="bodyStrong" style={{ minWidth: 48 }}>{WD[s.weekday]}</Text>
                  <Text style={{ flex: 1 }}>{s.label}</Text>
                </View>
              ))}
            </>
          ) : <Text tone="secondary">No fixed days. Train when you can.</Text>}
          {t.report ? (
            <Text testID="progress-report" tone="secondary">
              Since this program started: {count(t.report.totals.workouts, "workout")}, {Math.round(t.report.totals.durationMs / 3_600_000)} h, {fmtWeight(t.report.totals.volumeKg, u)} lifted, {count(Math.round(t.report.totals.sets), "set")}.
            </Text>
          ) : null}
          <NavGroup><NavItem testID="trainer-progress" title="See progress" onPress={() => router.push("/progress")} /></NavGroup>
        </>
      )}
      <Sheet visible={menu} onClose={() => setMenu(false)} title="My program">
        {built ? <MenuRow testID="trainer-settings" label="Program settings" sub="Schedule, goal, time. Workouts stay as they are" onPress={() => { setMenu(false); setTimeout(() => setSettings(true), 350); }} /> : null}
        {built ? <MenuRow testID="trainer-edit" label="Edit program" sub="Rebuilds this program's workouts" onPress={() => { setMenu(false); router.push({ pathname: "/programs/build", params: { edit: "1" } }); }} /> : null}
        <MenuRow testID="trainer-change" label="Change program" onPress={() => { setMenu(false); router.push({ pathname: "/plan", params: { s: "programs" } }); }} />
        <MenuRow testID="trainer-remove" label="Remove program" danger onPress={remove} />
      </Sheet>
      {p && built ? <ProgramSettingsSheet visible={settings} program={p} onClose={() => setSettings(false)} /> : null}
      <Sheet scroll visible={!!replace} onClose={() => setReplace(null)} title={replace ? (replace.keep ? "Swap it out too?" : `Replace ${replace.ex.name}`) : undefined}>
        {replace?.keep ? <MenuRow testID="replace-keep" label="Keep it here" onPress={() => setReplace(null)} /> : null}
        {replace && replace.alts.length === 0 ? <Text tone="secondary">No other exercise fits your equipment.</Text> : replace?.alts.map((o) => <MenuRow key={o.exerciseId} testID={`replace-${o.exerciseId}`} label={o.name} sub={o.equipment ?? undefined} onPress={() => doReplace(o)} />)}
      </Sheet>
      <Sheet scroll visible={!!raise} onClose={() => setRaise(null)} title="Update routine targets" footer={<Button testID="apply-progression-confirm" full label="Update targets" onPress={applyRaise} />}>
        {raise?.rows.map((row) => <Text key={row} style={{ fontVariant: ["tabular-nums"] }}>{row}</Text>)}
      </Sheet>
    </Page>
  );
}

function RoutineCard({ r, primary, onOpen, onStart, onRaise, onReplace, onExclude }: { r: TrainerRoutine; primary: boolean; onOpen: () => void; onStart: () => void; onRaise: () => void; onReplace: (e: TrainerExercise) => void; onExclude: (e: TrainerExercise) => void }) {
  const { c } = useTheme();
  const [menu, setMenu] = useState<TrainerExercise | null>(null);
  const [shown, setShown] = useState(primary);
  const Caret = shown ? CaretUp : CaretDown;
  return (
    <View testID={primary ? "next-workout-card" : `trainer-routine-${r.routineId}`}>
      <Block>
        <Pressable testID={`trainer-open-${r.routineId}`} accessibilityRole="button" accessibilityLabel={`Open ${r.name}`} onPress={onOpen} style={{ minHeight: 48, justifyContent: "center", gap: 4 }}>
          {primary ? <Text variant="label" tone="accent">Next workout</Text> : null}
          <ListName>{r.name}</ListName>
          <Text variant="label" tone="secondary" weight="regular">{count(r.exercises.length, "exercise")} · about {r.estMinutes} min</Text>
        </Pressable>
        {primary ? null : (
          <Pressable testID={`trainer-more-${r.routineId}`} accessibilityRole="button" accessibilityState={{ expanded: shown }} onPress={() => setShown((v) => !v)} style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Text variant="label">{shown ? "Hide exercises" : "See exercises"}</Text>
            <Caret size={18} color={c.text2} />
          </Pressable>
        )}
        {shown ? r.exercises.map((e) => (
          <View key={e.routineExerciseId} style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 56 }}>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <ListName variant="body">{e.name}</ListName>
              <Text variant="label" tone="secondary" weight="regular">{e.sets} × {e.reps} · {STATUS[e.status]}</Text>
              {e.advance ? <Pill label="Ready to go up" tone="accent" /> : null}
            </View>
            <IconButton testID={`trainer-ex-menu-${e.routineExerciseId}`} icon={DotsThree} label={`More options for ${e.name}`} onPress={() => setMenu(e)} />
          </View>
        )) : null}
        {shown && r.canProgress ? <Button testID={`apply-progression-${r.routineId}`} label="Update routine targets" kind="ghost" full onPress={onRaise} /> : null}
        <Button testID={primary ? "trainer-start-next" : `trainer-start-${r.routineId}`} label="Start" accessibilityLabel={`Start ${r.name}`} kind={primary ? "fern" : "ghost"} full onPress={onStart} />
      </Block>
      <Sheet visible={!!menu} onClose={() => setMenu(null)} title={menu?.name}>
        <MenuRow testID="trainer-ex-replace" label="Replace exercise" onPress={() => { const e = menu!; setMenu(null); setTimeout(() => onReplace(e), 350); }} />
        <MenuRow testID="trainer-ex-exclude" label="Don't recommend again" onPress={() => { const e = menu!; setMenu(null); onExclude(e); }} />
      </Sheet>
    </View>
  );
}
