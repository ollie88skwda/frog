"use no memo";
import { useRouter } from "expo-router";
import { CaretRight, Plus } from "phosphor-react-native";
import { useState } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useEngine } from "../../engine";
import { useTheme } from "../../theme";
import { Button, Text } from "../../ui";
import { LibraryList } from "../library/LibraryList";
import { SegBar } from "./SegBar";
import { ProgramsList } from "./Programs";
import { RoutinesList } from "./RoutinesList";

type Seg = "programs" | "routines" | "library";

/** Plan tab: active program card on top, then Programs / Routines / Library segments (web plan.tsx). */
export function PlanScreen() {
  const { c } = useTheme();
  const { top } = useSafeAreaInsets();
  const router = useRouter();
  const [seg, setSeg] = useState<Seg>("routines");
  const prog = useEngine("program.active", {}).data ?? null;
  const folders = useEngine("routine.folders", {}).data ?? [];
  const routines = useEngine("routine.list", {}).data ?? [];
  const folder = prog ? folders.find((f) => f.id === prog.folderId) : null;
  const inRotation = prog ? routines.filter((r) => r.routine.folderId === prog.folderId).length : 0;

  const header = (
    <View style={{ gap: 16 }}>
      <Text variant="title" accessibilityRole="header">Plan</Text>
      <View testID="plan-program-card" style={{ backgroundColor: c.surface, borderRadius: 12, padding: 16, gap: 8 }}>
        {prog ? (
          <>
            <Text variant="caption" tone="secondary" weight="semibold" style={{ letterSpacing: 1.3 }}>ACTIVE PROGRAM</Text>
            <Text variant="title" numberOfLines={1}>{folder?.name ?? "Your program"}</Text>
            <Text variant="label" tone="secondary">{inRotation} routine{inRotation === 1 ? "" : "s"} in rotation</Text>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Button testID="plan-trainer-btn" label="Trainer" kind="ghost" onPress={() => router.push("/trainer")} />
              <Button testID="plan-build-btn" label="Rebuild" kind="ghost" icon={<CaretRight size={18} color={c.text} />} onPress={() => router.push("/programs/build")} />
            </View>
          </>
        ) : (
          <>
            <Text variant="heading">Pick how you train</Text>
            <Text tone="secondary">Takes a minute.</Text>
            <Button testID="plan-build-btn" label="Build my program" kind="fern" icon={<Plus size={20} color={c.onAccent} weight="bold" />} onPress={() => router.push("/programs/build")} />
          </>
        )}
      </View>
      <SegBar prefix="plan-segment" value={seg} onChange={setSeg} options={[{ value: "programs", label: "Program" }, { value: "routines", label: "Routines" }, { value: "library", label: "Library" }]} />
    </View>
  );

  const pad = { paddingTop: top + 16, paddingHorizontal: 20 };
  return (
    <View testID="screen-plan" style={{ flex: 1, backgroundColor: c.bg }}>
      {seg === "routines" ? <RoutinesList header={header} pad={pad} /> : null}
      {seg === "library" ? <LibraryList header={header} pad={pad} /> : null}
      {seg === "programs" ? <ProgramsList header={header} pad={pad} /> : null}
    </View>
  );
}
