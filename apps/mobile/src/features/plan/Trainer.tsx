"use no memo";
import { count } from "../history/format";
import { useRouter } from "expo-router";
import { DotsThree } from "phosphor-react-native";
import { useState } from "react";
import { View } from "react-native";
import { useCall, useEngine, type SwapOption, type TrainerExercise, type TrainerReport, type TrainerRoutine } from "../../engine";
import { useTheme } from "../../theme";
import { Button, Dialog, EmptyState, IconButton, Sheet, Text, useToast } from "../../ui";
import { fmtWeight, useWeightUnit } from "./format";
import { Page } from "./Page";
import { Block as Box, MenuRow, Pill, useAttempt } from "./parts";

const Block = ({ testID, children }: { testID?: string; children: React.ReactNode }) => <View testID={testID}><Box>{children}</Box></View>;
import { useStartRoutine } from "./RoutinesList";
import { ProgramSettingsSheet } from "./ProgramSettings";

const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Trainer: next workout with Apply progression, per-exercise Replace, program settings, schedule. One header menu holds the secondary actions. */
export function TrainerScreen() {
  const router = useRouter();
  const call = useCall();
  const toast = useToast();
  const attempt = useAttempt();
  const start = useStartRoutine();
  const u = useWeightUnit();
  const t = useEngine("trainer.get", {}).data;
  const prog = useEngine("progress.get", { segment: "overview", range: "12w" }).data;
  const [menu, setMenu] = useState(false);
  const [rm, setRm] = useState(false);
  const [regen, setRegen] = useState(false);
  const [settings, setSettings] = useState(false);
  const [replace, setReplace] = useState<{ routineId: string; ex: TrainerExercise } | null>(null);
  const [alts, setAlts] = useState<SwapOption[]>([]);
  const p = t?.program ?? null;
  const routines: TrainerRoutine[] = t?.routines ?? [];
  const next = t?.next ? routines.find((r) => r.routineId === t.next!.routineId) ?? null : null;

  const applyProgression = (r: TrainerRoutine) => {
    const res = attempt(() => call("trainer.applyProgression", { routineId: r.routineId }), "Couldn't apply.");
    if (res) toast(res.changed ? `Updated ${res.changed} set${res.changed === 1 ? "" : "s"} in ${r.name}` : "Nothing to progress yet");
  };
  const openReplace = (routineId: string, ex: TrainerExercise) => {
    setAlts(attempt(() => call("trainer.alternatives", { routineExerciseId: ex.routineExerciseId })) ?? []);
    setReplace({ routineId, ex });
  };
  const doReplace = (o: SwapOption, target = replace) => {
    const r = target; setReplace(null);
    if (!r) return;
    attempt(() => {
      const d = call("routine.detail", { routineId: r.routineId });
      if (!d) throw new Error("Routine not found.");
      call("routine.update", {
        routineId: r.routineId,
        input: {
          name: d.routine.name, folderId: d.routine.folderId, description: d.routine.description,
          exercises: d.exercises.map((e, i) => ({
            exerciseId: e.id === r.ex.routineExerciseId ? o.exerciseId : e.exerciseId, orderIndex: i, supersetGroup: e.supersetGroup, restSec: e.restSec, note: e.note,
            sets: e.sets.map((s) => ({ setNo: s.setNo, setType: s.setType, targetWeightKg: e.id === r.ex.routineExerciseId ? null : s.targetWeightKg, targetReps: s.targetReps, targetRepsMax: s.targetRepsMax, targetDurationSec: s.targetDurationSec, targetDistanceM: s.targetDistanceM, targetRirMin: s.targetRirMin, targetRirMax: s.targetRirMax, laterality: s.laterality })),
          })),
        },
      });
    }, "Couldn't replace.");
    toast(`Replaced with ${o.name}`);
  };
  const exclude = (routineId: string, ex: TrainerExercise) => {
    attempt(() => call("exercise.setExcluded", { exerciseId: ex.exerciseId, excluded: true }));
    const a = attempt(() => call("trainer.alternatives", { routineExerciseId: ex.routineExerciseId })) ?? [];
    if (a[0]) doReplace(a[0], { routineId, ex }); else toast("Won't recommend it again");
  };

  const bw = prog && prog.segment === "overview" ? prog.bodyweight : [];
  return (
    <Page testID="screen-trainer" title="Trainer" right={p ? <IconButton testID="trainer-menu" icon={DotsThree} label="Program options" onPress={() => setMenu(true)} /> : undefined}>
      {!p || !t ? (
        <EmptyState title="No program yet" body="Build one and the trainer plans your next workout." action="Build my program" onAction={() => router.push("/programs/build")} />
      ) : (
        <>
          <View style={{ gap: 2 }}>
            <Text variant="caption" tone="secondary">ACTIVE PROGRAM</Text>
            <Text variant="heading">{t.folder?.name ?? "Your program"}</Text>
          </View>
          {next ? <RoutineCard r={next} u={u} primary onStart={() => start(next.routineId)} onApply={() => applyProgression(next)} onReplace={(ex) => openReplace(next.routineId, ex)} onExclude={(ex) => exclude(next.routineId, ex)} /> : <Text tone="secondary">No workout queued.</Text>}
          {routines.filter((r) => r.routineId !== next?.routineId).length ? <Text variant="heading">Other workouts</Text> : null}
          {routines.filter((r) => r.routineId !== next?.routineId).map((r) => (
            <RoutineCard key={r.routineId} r={r} u={u} onStart={() => start(r.routineId)} onApply={() => applyProgression(r)} onReplace={(ex) => openReplace(r.routineId, ex)} onExclude={(ex) => exclude(r.routineId, ex)} />
          ))}
          {t.schedule.length ? (
            <>
              <Text variant="heading">Schedule</Text>
              {t.schedule.map((s) => (
                <View key={s.weekday} style={{ flexDirection: "row", gap: 12, minHeight: 44, alignItems: "center" }}>
                  <Text variant="bodyStrong" style={{ width: 48 }}>{WD[s.weekday]}</Text>
                  <Text style={{ flex: 1 }}>{s.label}</Text>
                </View>
              ))}
            </>
          ) : <Text tone="secondary">Flexible: train when you can, the trainer picks the neglected session.</Text>}
          {t.report ? <ProgressReport r={t.report} u={u} /> : null}
          {bw.length > 1 ? (
            <Block testID="trainer-bodyweight">
              <Text variant="caption" tone="secondary">BODYWEIGHT</Text>
              <Text variant="heading">{fmtWeight(bw[bw.length - 1]!.v, u)}</Text>
              <Text variant="label" tone="secondary">{bw[bw.length - 1]!.v - bw[0]!.v >= 0 ? "+" : ""}{fmtWeight(Math.abs(bw[bw.length - 1]!.v - bw[0]!.v), u)} over {bw.length} weigh-ins</Text>
            </Block>
          ) : null}
          {prog && prog.segment === "overview" && prog.muscleSets.length ? (
            <Block testID="trainer-sets-region">
              <Text variant="caption" tone="secondary">SETS THIS WEEK</Text>
              {prog.muscleSets.slice(0, 6).map((m) => (
                <View key={m.muscle} style={{ flexDirection: "row", gap: 8, alignItems: "center", minHeight: 28 }}>
                  <Text variant="label" style={{ width: 100 }} numberOfLines={1}>{m.label}</Text>
                  <View style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: "#8883" }}><View style={{ width: `${Math.min(1, m.sets / 20) * 100}%`, height: 6, borderRadius: 3, backgroundColor: m.band === "ok" ? "#3a8" : "#888" }} /></View>
                  <Text variant="label" tone="secondary" style={{ width: 32, textAlign: "right" }}>{m.sets}</Text>
                </View>
              ))}
            </Block>
          ) : null}
        </>
      )}
      <Sheet visible={menu} onClose={() => setMenu(false)} title="Program">
        <MenuRow testID="trainer-settings" label="Program settings" sub="Schedule, goal, equipment, time" onPress={() => { setMenu(false); setTimeout(() => setSettings(true), 350); }} />
        <MenuRow testID="trainer-edit" label="Edit program" sub="Slots, sets, deload" onPress={() => { setMenu(false); router.push({ pathname: "/programs/build", params: { edit: "1" } }); }} />
        <MenuRow testID="trainer-rebuild" label="Regenerate program" sub="Rebuild from new answers" onPress={() => { setMenu(false); setRegen(true); }} />
        <MenuRow testID="trainer-remove" label="Remove this program" danger onPress={() => { setMenu(false); setRm(true); }} />
      </Sheet>
      {p ? <ProgramSettingsSheet visible={settings} program={p} onClose={() => setSettings(false)} /> : null}
      <Sheet visible={!!replace} onClose={() => setReplace(null)} title={replace ? `Replace ${replace.ex.name}` : undefined}>
        {alts.length === 0 ? <Text tone="secondary">No alternatives found.</Text> : alts.map((o) => <MenuRow key={o.exerciseId} testID={`replace-${o.exerciseId}`} label={o.name} sub={o.equipment ?? undefined} onPress={() => doReplace(o)} />)}
      </Sheet>
      <Dialog visible={regen} onClose={() => setRegen(false)} title="Regenerate program?" body="Rebuild this program's workouts from new answers. Current routines are replaced." confirm="Continue" onConfirm={() => router.push({ pathname: "/programs/build", params: { edit: "1" } })} />
      <Dialog visible={rm} onClose={() => setRm(false)} title="Remove this program?" body="Your routines stay. Only the program link is removed." confirm="Remove" danger
        onConfirm={() => { if (p && attempt(() => call("program.delete", { programId: p.id }))) { toast("Program removed"); router.back(); } }} />
    </Page>
  );
}

function RoutineCard({ r, u, primary, onStart, onApply, onReplace, onExclude }: { r: TrainerRoutine; u: "kg" | "lb"; primary?: boolean; onStart: () => void; onApply: () => void; onReplace: (e: TrainerExercise) => void; onExclude: (e: TrainerExercise) => void }) {
  const [open, setOpen] = useState<TrainerExercise | null>(null);
  return (
    <Block testID={primary ? "next-workout-card" : `trainer-routine-${r.routineId}`}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          {primary ? <Text variant="caption" tone="accent" weight="semibold">NEXT WORKOUT</Text> : null}
          <Text variant="bodyStrong" numberOfLines={1}>{r.name}</Text>
          <Text variant="label" tone="secondary">{count(r.exercises.length, "lift")} · ~{r.estMinutes} min</Text>
        </View>
        <Button testID={primary ? "trainer-start-next" : `trainer-start-${r.routineId}`} label="Start" kind={primary ? "fern" : "ghost"} onPress={onStart} />
      </View>
      {r.exercises.map((e) => (
        <View key={e.routineExerciseId} style={{ flexDirection: "row", alignItems: "center", minHeight: 48 }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1}>{e.name}</Text>
            <Text variant="label" tone="secondary">{e.sets} × {e.reps}{e.advance && e.nextWeightKg.find((x) => x != null) != null ? ` · next ${fmtWeight(e.nextWeightKg.find((x) => x != null), u)}` : ""}</Text>
          </View>
          {e.advance ? <Pill label="Progress" tone="accent" /> : null}
          <IconButton testID={`trainer-ex-menu-${e.routineExerciseId}`} icon={DotsThree} label={`${e.name} options`} onPress={() => setOpen(e)} />
        </View>
      ))}
      {r.canProgress ? <Button testID={`apply-progression-${r.routineId}`} label="Apply progression" kind="ghost" onPress={onApply} /> : null}
      <Sheet visible={!!open} onClose={() => setOpen(null)} title={open?.name}>
        <MenuRow testID="trainer-ex-replace" label="Replace exercise" onPress={() => { const e = open!; setOpen(null); setTimeout(() => onReplace(e), 350); }} />
        <MenuRow testID="trainer-ex-exclude" label="Don't recommend again" onPress={() => { const e = open!; setOpen(null); onExclude(e); }} />
      </Sheet>
    </Block>
  );
}

function ProgressReport({ r, u }: { r: TrainerReport; u: "kg" | "lb" }) {
  const { c } = useTheme();
  const maxS = Math.max(1, ...r.consistency.map((w) => w.sessions));
  const stat = (label: string, value: string) => (
    <View key={label} style={{ flex: 1, minWidth: 120, gap: 2 }}><Text variant="caption" tone="secondary">{label.toUpperCase()}</Text><Text variant="bodyStrong">{value}</Text></View>
  );
  const flagTone = (s: string) => (s === "progressing" ? "accent" : s === "maintaining" ? "neutral" : "attn") as "accent" | "neutral" | "attn";
  return (
    <Block testID="progress-report">
      <Text variant="caption" tone="secondary">PROGRESS REPORT</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
        {stat("Workouts", String(r.totals.workouts))}
        {stat("Time", `${Math.round(r.totals.durationMs / 3_600_000)}h`)}
        {stat("Volume", fmtWeight(r.totals.volumeKg, u))}
        {stat("Sets", String(Math.round(r.totals.sets)))}
      </View>
      <Text variant="label" tone="secondary">Weekly consistency (8 weeks)</Text>
      <View testID="consistency-bars" accessibilityLabel={`Sessions per week, last 8 weeks: ${r.consistency.map((w) => w.sessions).join(", ")}`} style={{ flexDirection: "row", alignItems: "flex-end", gap: 4, height: 56 }}>
        {r.consistency.map((w, i) => <View key={i} style={{ flex: 1, height: Math.max(4, (w.sessions / maxS) * 52), borderRadius: 3, backgroundColor: w.sessions ? c.accent : c.hover }} />)}
      </View>
      {r.regionSets.length ? (<>
        <Text variant="label" tone="secondary">Sets per region, last 7 days (aim 10-20)</Text>
        {r.regionSets.map((x) => (
          <View key={x.region} testID={`trainer-region-${x.region}`} style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 28 }}>
            <Text variant="label" style={{ width: 84 }} numberOfLines={1}>{x.label}</Text>
            <View style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: c.hover }}><View style={{ width: `${Math.min(1, x.sets / 20) * 100}%`, height: 6, borderRadius: 3, backgroundColor: x.sets >= 10 && x.sets <= 20 ? c.accent : c.field }} /></View>
            <Text variant="label" tone="secondary" style={{ width: 36, textAlign: "right", fontVariant: ["tabular-nums"] }}>{Math.round(x.sets * 10) / 10}</Text>
          </View>
        ))}
      </>) : null}
      {r.exerciseFlags.length ? (<>
        <Text variant="label" tone="secondary">Exercise progression</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {r.exerciseFlags.map((f) => <Pill key={f.exerciseId} label={`${f.name} · ${f.status === "no_data" ? "no data" : f.status}`} tone={flagTone(f.status)} />)}
        </View>
      </>) : null}
    </Block>
  );
}
