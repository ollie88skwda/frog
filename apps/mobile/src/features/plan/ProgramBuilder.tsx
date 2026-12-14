"use no memo";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { View } from "react-native";
import { useCall, useEngine, type Json, type RoutineExerciseInput } from "../../engine";
import { useTheme } from "../../theme";
import { Button, Chip, Dialog, Text, TextField, useToast } from "../../ui";
import { Page } from "./Page";
import { Block, Pill, useAttempt } from "./parts";
import { scheduleLabel } from "./Programs";
import { TEMPLATES, type Template } from "./programData";

const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

/** "Build my program": pick a template, set days and name, materialize routines into a folder (web program-builder, simplified wizard). */
export function ProgramBuilderScreen({ template }: { template?: string }) {
  const { c } = useTheme();
  const router = useRouter();
  const call = useCall();
  const toast = useToast();
  const attempt = useAttempt();
  const active = useEngine("program.active", {}).data ?? null;
  const lib = useEngine("exercise.list", { filter: { limit: 2000 } }).data ?? [];
  const [tid, setTid] = useState(template && TEMPLATES.some((t) => t.id === template) ? template : TEMPLATES[0]!.id);
  const t = TEMPLATES.find((x) => x.id === tid)!;
  const [days, setDays] = useState<number[]>(t.schedule.kind === "weekdays" ? t.schedule.days : [1, 3, 5]);
  const [confirm, setConfirm] = useState(false);
  const [building, setBuilding] = useState(false);

  const plan = useMemo(() => t.sessions.map((s) => ({
    name: s.name,
    rows: s.slots.map((sl) => {
      const hit = sl.menu.map((k) => lib.find((e) => norm(e.name) === norm(k)) ?? lib.find((e) => norm(e.name).includes(norm(k)))).find(Boolean);
      return { slot: sl, ex: hit ?? null };
    }),
  })), [t, lib]);
  const missing = plan.flatMap((s) => s.rows.filter((r) => !r.ex)).length;

  const build = () => {
    setBuilding(true);
    const ok = attempt(() => {
      const folder = call("routine.createFolder", { name: t.name });
      plan.forEach((s, si) => {
        const exercises: RoutineExerciseInput[] = s.rows.filter((r) => r.ex).map((r, i) => ({
          exerciseId: r.ex!.id, orderIndex: i,
          sets: Array.from({ length: r.slot.sets }, (_, n) => ({ setNo: n + 1, targetReps: r.slot.reps[0], targetRepsMax: r.slot.reps[1], targetRirMin: r.slot.rir[0], targetRirMax: r.slot.rir[1] })),
        }));
        call("routine.create", { input: { name: plan.length > 1 ? `${t.name} · ${s.name}` : t.name === s.name ? s.name : `${t.name} · ${s.name}`, folderId: folder.id, exercises } });
        void si;
      });
      const config: Record<string, Json> = { templateId: t.id, schedule: t.schedule.kind === "weekdays" ? { kind: "weekdays", days } : { kind: "interval", everyDays: t.schedule.everyDays } };
      call("program.create", { source: "generated", folderId: folder.id, config });
      return true;
    }, "Couldn't build the program.");
    setBuilding(false);
    if (ok) { toast("Program built. Routines are in your plan."); router.replace("/plan"); }
  };

  return (
    <Page testID="screen-program-builder" title="Build my program" footer={<Button testID="program-build" label={building ? "Building…" : active ? "Rebuild my routines" : "Build my program"} kind="ink" full disabled={building} onPress={() => (active ? setConfirm(true) : build())} />}>
      <Text variant="label" tone="secondary" weight="semibold">Template</Text>
      <View style={{ gap: 8 }}>
        {TEMPLATES.map((x) => (
          <Block key={x.id} style={x.id === tid ? { backgroundColor: c.accentSoft } : undefined}>
            <View testID={`template-${x.id}`} style={{ gap: 4 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Text variant="bodyStrong" style={{ flex: 1 }}>{x.name}</Text>
                {x.id === tid ? <Pill label="Selected" tone="accent" /> : <Button label="Use" kind="ghost" onPress={() => { setTid(x.id); if (x.schedule.kind === "weekdays") setDays(x.schedule.days); }} />}
              </View>
              <Text variant="label" tone="secondary">{x.short}</Text>
            </View>
          </Block>
        ))}
      </View>
      <Text variant="label" tone="secondary" weight="semibold">Schedule</Text>
      {t.schedule.kind === "weekdays" ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {WD.map((d, i) => <Chip key={d} label={d} selected={days.includes(i)} onPress={() => setDays((l) => (l.includes(i) ? l.filter((x) => x !== i) : [...l, i].sort()))} />)}
        </View>
      ) : null}
      <Text tone="secondary">{t.schedule.kind === "weekdays" ? `${days.length}×/wk` : scheduleLabel(t.schedule)} · {t.minutes[0]}-{t.minutes[1]} min per workout</Text>
      <Text variant="label" tone="secondary" weight="semibold">What you'll get</Text>
      {plan.map((s) => (
        <Block key={s.name}>
          <Text variant="bodyStrong">{s.name}</Text>
          {s.rows.map((r) => (
            <View key={r.slot.slot} testID={`program-slot-${r.slot.slot}`} style={{ flexDirection: "row", gap: 8 }}>
              <Text style={{ flex: 1 }} numberOfLines={1} tone={r.ex ? "primary" : "attn"}>{r.ex?.name ?? `${r.slot.menu[0]} (not in library)`}</Text>
              <Text tone="secondary" style={{ fontVariant: ["tabular-nums"] }}>{r.slot.sets}×{r.slot.reps[0]}-{r.slot.reps[1]}</Text>
            </View>
          ))}
        </Block>
      ))}
      {missing ? <Text tone="attn">{missing} slot{missing === 1 ? "" : "s"} have no match in your library and will be skipped.</Text> : null}
      <Dialog visible={confirm} onClose={() => setConfirm(false)} title="Rebuild your routines?" body="This adds a new folder of routines and makes it your active program. Your old routines stay." confirm="Rebuild" onConfirm={build} />
    </Page>
  );
}
