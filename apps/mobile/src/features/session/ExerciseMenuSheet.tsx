import { useSetupNote } from "./useSetupNote";
import { Pressable, View } from "react-native";
import { ArrowsClockwise, Calculator, ClockCounterClockwise, Fire, Hourglass, Note, Sliders, Timer, Trash, Wrench } from "phosphor-react-native";
import type { SessionBlockView, SessionView } from "../../engine";
import { radius, useTheme } from "../../theme";
import { Chip, NavGroup, Sheet, Text, TextScaleCap, MenuRow } from "../../ui";
import { PREF, usePref } from "../settings/device-prefs";
import { Label, Wrap } from "./sheetParts";
import { fmtClock } from "./units";

export type ExerciseMenuAction = "setup" | "machine" | "warmup" | "plates" | "more" | "rest" | "swap" | "later" | "history" | "remove";

export function ExerciseMenuSheet({ visible, block, onClose, onAction }: { visible: boolean; block: SessionBlockView; onClose: () => void; onAction: (k: ExerciseMenuAction) => void }) {
  const { c } = useTheme();
  const setup = useSetupNote(block.exercise.id);
  const row = (k: ExerciseMenuAction, icon: typeof Note, label: string, value?: string, danger?: boolean) => (
    <MenuRow testID={`session-menu-${k}`} icon={icon} label={label} value={value} danger={danger} onPress={() => onAction(k)} />
  );
  const tile = (k: ExerciseMenuAction, I: typeof Note, label: string) => (
    <Pressable key={k} testID={`session-menu-${k}`} accessibilityRole="button" accessibilityLabel={label} onPress={() => onAction(k)}
      style={({ pressed }) => ({ flexGrow: 1, flexBasis: 64, minHeight: 72, padding: 4, borderRadius: radius.lg, alignItems: "center", justifyContent: "center", gap: 4, backgroundColor: pressed ? c.active : c.secondary })}>
      <I size={24} color={c.text} />
      <TextScaleCap value={1.1}><Text variant="label" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{label}</Text></TextScaleCap>
    </Pressable>
  );
  return (
    <Sheet visible={visible} onClose={onClose} title="Exercise options" scroll>
      <View testID="session-menu-sheet" style={{ gap: 12 }}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {tile("swap", ArrowsClockwise, "Swap")}
          {tile("warmup", Fire, "Warm-up")}
          {tile("plates", Calculator, "Plates")}
          {tile("history", ClockCounterClockwise, "History")}
        </View>
        <NavGroup>
          {row("setup", Note, "Setup note", setup ? setup : "Add")}
          {row("machine", Wrench, "Machine", block.machine?.name ?? "None")}
          {row("rest", Timer, "Rest reminder", block.restSec ? fmtClock(block.restSec) : "Default")}
          {row("more", Sliders, "More settings")}
        </NavGroup>
        <View style={{ marginTop: 12 }}>
          <NavGroup>
            {row("later", Hourglass, "Do this exercise last")}
            {row("remove", Trash, "Remove from this workout", undefined, true)}
          </NavGroup>
        </View>
      </View>
    </Sheet>
  );
}

/** The settings that rarely change. */
export function MoreSettingsSheet({ visible, block, view, onClose, onSides, onUnit, onSuperset }: {
  visible: boolean; block: SessionBlockView; view: SessionView; onClose: () => void;
  onSides: (perSide: boolean) => void; onUnit: (unit: "lb" | "kg") => void; onSuperset: (on: boolean) => void;
}) {
  const unit = block.exercise.weightUnit ?? view.units.weight;
  const [firstPref, setFirstPref] = usePref(PREF.firstSide, "left");
  const perSide = block.exercise.laterality === "unilateral";
  const paired = block.supersetGroup != null;
  const pick = (testID: string, title: string, options: [string, boolean, () => void][]) => (
    <View testID={testID} style={{ gap: 8 }}>
      <Label>{title}</Label>
      <Wrap>{options.map(([label, on, press]) => <Chip key={label} label={label} selected={on} onPress={() => { if (!on) press(); }} />)}</Wrap>
    </View>
  );
  return (
    <Sheet visible={visible} onClose={onClose} title="More settings" scroll>
      {pick("session-menu-sides", "Sides", [["Both together", !perSide, () => onSides(false)], ["One side at a time", perSide, () => onSides(true)]])}
      {perSide ? pick("session-menu-firstSide", "Start with", [["Left", firstPref !== "right", () => setFirstPref("left")], ["Right", firstPref === "right", () => setFirstPref("right")]]) : null}
      {pick("session-menu-unit", "Weight unit", [["lb", unit === "lb", () => onUnit("lb")], ["kg", unit === "kg", () => onUnit("kg")]])}
      {pick("session-menu-superset", "Superset with next exercise", [["Off", !paired, () => onSuperset(false)], ["On", paired, () => onSuperset(true)]])}
    </Sheet>
  );
}
