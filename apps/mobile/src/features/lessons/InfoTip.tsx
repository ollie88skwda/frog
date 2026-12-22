"use no memo";
import { Info } from "phosphor-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { useTheme } from "../../theme";
import { Sheet, Text } from "../../ui";
import { getPref, setPref, usePref } from "../settings/device-prefs";
import { LESSONS, type LessonId } from "./lessons";

/** Small "i" that opens a short tip sheet. The dot is accent until the tip has been read once. */
export function InfoTip({ id }: { id: LessonId }) {
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  const [seen] = usePref("lessons-seen", "");
  const lesson = LESSONS[id];
  const isSeen = seen.split(",").includes(id);
  function close() {
    setOpen(false);
    const cur = getPref("lessons-seen") ?? "";
    if (!cur.split(",").includes(id)) setPref("lessons-seen", cur ? `${cur},${id}` : id);
  }
  return (
    <>
      <Pressable testID={`infotip-${id}`} accessibilityRole="button" accessibilityLabel={`About ${lesson.title}`} onPress={() => setOpen(true)} hitSlop={12} style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}>
        <Info size={20} weight={isSeen ? "regular" : "fill"} color={isSeen ? c.text2 : c.accent} />
      </Pressable>
      <Sheet visible={open} onClose={close} title={lesson.title}>
        <View testID={`lesson-${id}`} style={{ gap: 8 }}>
          {lesson.body.map((l) => <Text key={l} tone="secondary">{l}</Text>)}
        </View>
      </Sheet>
    </>
  );
}

/** The web's plain "i" button (InfoNote / HintTip): a title and a few lines in a sheet. */
export function InfoNote({ title, lines, testID }: { title: string; lines: string[]; testID?: string }) {
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={`About ${title}`} onPress={() => setOpen(true)} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
        <Info size={20} color={c.text2} />
      </Pressable>
      <Sheet visible={open} onClose={() => setOpen(false)} title={title}>
        <View testID={testID ? `${testID}-body` : undefined} style={{ gap: 8 }}>
          {lines.map((l) => <Text key={l} tone="secondary">{l}</Text>)}
        </View>
      </Sheet>
    </>
  );
}
