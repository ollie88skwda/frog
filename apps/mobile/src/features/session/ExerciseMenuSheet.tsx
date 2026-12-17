import { useSetupNote } from "./useSetupNote";
import { ScrollView, View } from "react-native";
import { ArrowsClockwise, ArrowsLeftRight, Barbell, Calculator, ClockCounterClockwise, Fire, Hourglass, LinkSimple, ListPlus, Note, Scales, Timer, Trash, Wrench } from "phosphor-react-native";
import type { SessionBlockView, SessionView } from "../../engine";
import { Sheet } from "../../ui";
import { PREF, usePref } from "../settings/device-prefs";
import { Row } from "./sheetParts";

export type ExerciseMenuAction = "setup" | "machine" | "warmup" | "plates" | "sides" | "firstSide" | "superset" | "rest" | "unit" | "swap" | "later" | "history" | "remove";

export function ExerciseMenuSheet({ visible, block, view, onClose, onAction }: { visible: boolean; block: SessionBlockView; view: SessionView; onClose: () => void; onAction: (k: ExerciseMenuAction) => void }) {
  const unit = block.exercise.weightUnit ?? view.units.weight;
  const [firstPref] = usePref(PREF.firstSide, "left");
  const setup = useSetupNote(block.exercise.id);
  const row = (k: ExerciseMenuAction, icon: typeof Note, label: string, value?: string, danger?: boolean) => (
    <Row key={k} testID={`session-menu-${k}`} icon={icon} label={label} value={value} danger={danger} onPress={() => onAction(k)} />
  );
  return (
    <Sheet visible={visible} onClose={onClose} title={block.exercise.name}>
      <ScrollView testID="session-menu" showsVerticalScrollIndicator={false}>
        <View style={{ gap: 8 }}>
          <View style={{ gap: 4 }}>
            {row("setup", Note, "Setup notes", setup ? (setup.length > 24 ? `${setup.slice(0, 24)}…` : setup) : "Add")}
            {row("machine", Wrench, "Machine", block.machine?.name ?? "None")}
            {row("warmup", Fire, "Warm-up sets")}
            {row("plates", Calculator, "Plate calculator")}
          </View>
          <View style={{ gap: 4 }}>
            {row("sides", ArrowsLeftRight, "Sides", block.exercise.laterality === "unilateral" ? "Per side" : "Both")}
            {block.exercise.laterality === "unilateral" ? row("firstSide", ArrowsLeftRight, "Start with", firstPref === "right" ? "Right" : "Left") : null}
            {row("superset", LinkSimple, "Superset with next", block.supersetGroup != null ? "On" : "Off")}
            {row("rest", Timer, "Rest timer", block.restSec ? `${block.restSec}s` : "Auto")}
            {row("unit", Scales, "Weight unit", unit)}
          </View>
          <View style={{ gap: 4 }}>
            {row("swap", ArrowsClockwise, "Swap exercise")}
            {row("later", Hourglass, "Do this later")}
            {row("history", ClockCounterClockwise, "History and records")}
          </View>
          <View>{row("remove", Trash, "Remove exercise", undefined, true)}</View>
        </View>
      </ScrollView>
    </Sheet>
  );
}
