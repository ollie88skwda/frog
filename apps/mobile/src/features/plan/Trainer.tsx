"use no memo";
import { useRouter } from "expo-router";
import { View } from "react-native";
import { useCall, useEngine } from "../../engine";
import { Button, Dialog, EmptyState, Text, useToast } from "../../ui";
import { useState } from "react";
import { Page } from "./Page";
import { Block, Pill, useAttempt } from "./parts";
import { useStartRoutine } from "./RoutinesList";

const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Trainer: active program schedule, next workout, overload suggestions, program settings (web trainer.tsx, read model from trainer.get). */
export function TrainerScreen() {
  const router = useRouter();
  const call = useCall();
  const toast = useToast();
  const attempt = useAttempt();
  const start = useStartRoutine();
  const t = useEngine("trainer.get", {}).data;
  const [rm, setRm] = useState(false);
  const p = t?.program ?? null;
  return (
    <Page testID="screen-trainer" title="Trainer">
      {!p || !t ? (
        <EmptyState title="No program yet" body="Build one and the trainer plans your next workout." action="Build my program" onAction={() => router.push("/programs/build")} />
      ) : (
        <>
          <Block>
            <Text variant="caption" tone="secondary">ACTIVE PROGRAM</Text>
            <Text variant="heading">{t.folder?.name ?? "Your program"}</Text>
            {t.next ? <>
              <Text tone="secondary">Next workout</Text>
              <Text variant="bodyStrong">{t.next.routineName}</Text>
              <Button testID="trainer-start-next" label="Start next workout" kind="fern" onPress={() => t.next && start(t.next.routineId)} />
            </> : <Text tone="secondary">No workout queued.</Text>}
          </Block>
          <Text variant="heading">Schedule</Text>
          {t.schedule.length === 0 ? <Text tone="secondary">Flexible: train when you can, the trainer picks the neglected session.</Text> : t.schedule.map((s) => (
            <View key={s.weekday} style={{ flexDirection: "row", gap: 12, minHeight: 44, alignItems: "center" }}>
              <Text variant="bodyStrong" style={{ width: 48 }}>{WD[s.weekday]}</Text>
              <Text style={{ flex: 1 }}>{s.label}</Text>
            </View>
          ))}
          <Text variant="heading">Overload</Text>
          {t.overload.length === 0 ? <Text tone="secondary">No data yet.</Text> : t.overload.map((o) => (
            <View key={o.exerciseId} style={{ gap: 2, minHeight: 56 }}>
              <Text variant="bodyStrong">{o.exerciseName}</Text>
              <Text tone="secondary">{o.suggestion}</Text>
              <Pill label={o.ruleId} />
            </View>
          ))}
          <Button testID="trainer-rebuild" label="Regenerate program" kind="ghost" onPress={() => router.push({ pathname: "/programs/build" })} />
          <Button testID="trainer-remove" label="Remove this program" kind="danger" onPress={() => setRm(true)} />
          <Dialog visible={rm} onClose={() => setRm(false)} title="Remove this program?" body="Your routines stay. Only the program link is removed." confirm="Remove" danger
            onConfirm={() => { if (attempt(() => call("program.delete", { programId: p.id }))) { toast("Program removed"); router.back(); } }} />
        </>
      )}
    </Page>
  );
}
