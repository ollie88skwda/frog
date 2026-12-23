import { useSetupNote } from "./useSetupNote";
import { Pressable, ScrollView, View } from "react-native";
import { ArrowsClockwise, ArrowsLeftRight, Calculator, ClockCounterClockwise, Fire, Hourglass, LinkSimple, Note, Scales, Timer, Trash, Wrench } from "phosphor-react-native";
import type { SessionBlockView, SessionView } from "../../engine";
import { radius, useTheme } from "../../theme";
import { Sheet, Text, TextScaleCap } from "../../ui";
import { PREF, usePref } from "../settings/device-prefs";
import { Row } from "./sheetParts";

export type ExerciseMenuAction = "setup" | "machine" | "warmup" | "plates" | "sides" | "firstSide" | "superset" | "rest" | "unit" | "swap" | "later" | "history" | "remove";

export function ExerciseMenuSheet({ visible, block, view, onClose, onAction }: { visible: boolean; block: SessionBlockView; view: SessionView; onClose: () => void; onAction: (k: ExerciseMenuAction) => void }) {
  const { c } = useTheme();
  const unit = block.exercise.weightUnit ?? view.units.weight;
  const [firstPref] = usePref(PREF.firstSide, "left");
  const setup = useSetupNote(block.exercise.id);
  const row = (k: ExerciseMenuAction, icon: typeof Note, label: string, value?: string, danger?: boolean) => (
    <Row key={k} testID={`session-menu-${k}`} icon={icon} label={label} value={value} danger={danger} onPress={() => onAction(k)} />
  );
  const perSide = block.exercise.laterality === "unilateral";
  const tile = (k: ExerciseMenuAction, I: typeof Note, label: string) => (
    <Pressable key={k} testID={`session-menu-${k}`} accessibilityRole="button" accessibilityLabel={label} onPress={() => onAction(k)}
      style={({ pressed }) => ({ flex: 1, minHeight: 72, borderRadius: radius.lg, alignItems: "center", justifyContent: "center", gap: 4, backgroundColor: pressed ? c.active : c.secondary })}>
      <I size={24} color={c.text} />
      <TextScaleCap value={1.1}><Text variant="label" numberOfLines={1}>{label}</Text></TextScaleCap>
    </Pressable>
  );
  return (
    <Sheet visible={visible} onClose={onClose} title={block.exercise.name}>
      <ScrollView testID="session-menu-sheet" showsVerticalScrollIndicator={false} bounces={false}>
        <View style={{ gap: 12 }}>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {tile("swap", ArrowsClockwise, "Swap")}
            {tile("warmup", Fire, "Warm-up")}
            {tile("plates", Calculator, "Plates")}
            {tile("history", ClockCounterClockwise, "History")}
          </View>
          <View style={{ gap: 8 }}>
            {row("setup", Note, "Setup notes", setup ? setup : "Add")}
            {row("machine", Wrench, "Machine", block.machine?.name ?? "None")}
            {row("sides", ArrowsLeftRight, "Sides", perSide ? "One at a time" : "Both together")}
            {perSide ? row("firstSide", ArrowsLeftRight, "Start with", firstPref === "right" ? "Right" : "Left") : null}
            {row("rest", Timer, "Rest reminder", block.restSec ? `${block.restSec} sec` : "Auto")}
            {row("unit", Scales, "Weight unit", unit)}
            {row("superset", LinkSimple, "Pair with next lift (superset)", block.supersetGroup != null ? "On" : "Off")}
          </View>
          <View style={{ gap: 8 }}>
            {row("later", Hourglass, "Do this lift last")}
            {row("remove", Trash, "Remove from this workout", undefined, true)}
          </View>
        </View>
      </ScrollView>
    </Sheet>
  );
}
