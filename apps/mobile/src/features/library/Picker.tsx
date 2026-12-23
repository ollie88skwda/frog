"use no memo";
import { CheckCircle, Plus, X } from "phosphor-react-native";
import { useMemo, useState } from "react";
import { FlatList, KeyboardAvoidingView, Modal, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useEngine, type ExerciseListItem } from "../../engine";
import { useTheme } from "../../theme";
import { Button, EmptyState, IconButton, Text, ToastHost, useModalGate } from "../../ui";
import { buildItems, ExerciseRow, FilterBar, useExerciseFilter } from "./LibraryList";

/** Full-screen exercise picker (routine editor add / swap / match). Virtualized; shares filter + rows with the Library. */
export function ExercisePicker({ visible, title = "Add exercise", initialQuery = "", exclude, onPick, onPickMany, onClose, onCreate }: {
  visible: boolean; title?: string; initialQuery?: string; exclude?: string[]; onPick: (e: ExerciseListItem) => void; /** given: taps tick rows and one button adds them all */ onPickMany?: (list: ExerciseListItem[]) => void; onClose: () => void; /** picked: what was ticked before he chose to make a new one */ onCreate?: (name: string, picked: ExerciseListItem[]) => void;
}) {
  const { c } = useTheme();
  const { top, bottom } = useSafeAreaInsets();
  const gated = useModalGate(visible);
  return (
    <Modal visible={gated} animationType="slide" onRequestClose={onClose} presentationStyle="fullScreen">
      {visible ? <Inner {...{ title, initialQuery, exclude, onPick, onPickMany, onClose, onCreate, c, top, bottom }} /> : null}
    </Modal>
  );
}

function Inner({ title, initialQuery, exclude, onPick, onPickMany, onClose, onCreate, c, top, bottom }: { title: string; initialQuery: string; exclude?: string[]; onPick: (e: ExerciseListItem) => void; onPickMany?: (list: ExerciseListItem[]) => void; onClose: () => void; onCreate?: (n: string, picked: ExerciseListItem[]) => void; c: ReturnType<typeof useTheme>["c"]; top: number; bottom: number }) {
  const f = useExerciseFilter(initialQuery);
  const [picked, setPicked] = useState<ExerciseListItem[]>([]);
  const toggle = (e: ExerciseListItem) => setPicked((l) => (l.some((x) => x.id === e.id) ? l.filter((x) => x.id !== e.id) : [...l, e]));
  const list = useEngine("exercise.list", { filter: f.filter }).data ?? [];
  const { inRegion } = f;
  const items = useMemo(() => buildItems(inRegion(exclude ? list.filter((e) => !exclude.includes(e.id)) : list), f.active, "flat", f.filter.query), [list, inRegion, f.active, f.filter.query, exclude]);
  return (
    <KeyboardAvoidingView testID="routine-picker" behavior="padding" keyboardVerticalOffset={-bottom} style={{ flex: 1, backgroundColor: c.bg, paddingTop: top + 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 20, gap: 8, minHeight: 48, paddingBottom: 8 }}>
        <Text variant="heading" accessibilityRole="header" style={{ flex: 1 }}>{title}</Text>
        {onCreate ? <Button testID="routine-picker-new" label="New" kind="ghost" icon={<Plus size={18} color={c.text} />} onPress={() => onCreate(f.query.trim(), picked)} /> : null}
        <IconButton testID="routine-picker-close" icon={X} label="Close" onPress={onClose} />
      </View>
      <ToastHost inline style={{ marginHorizontal: 20, marginBottom: 8 }} />
      <View style={{ paddingHorizontal: 20, paddingBottom: 8 }}><FilterBar f={f} searchID="routine-picker-search" autoFocus /></View>
      <FlatList
        data={items} keyExtractor={(i) => i.key} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" initialNumToRender={14} windowSize={9} removeClippedSubviews
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: picked.length ? 16 : bottom + 24 }}
        extraData={picked}
        ListEmptyComponent={<View><EmptyState title="No exercises match" body="Try a shorter name or clear a filter." />{onCreate && f.query.trim() ? <Button testID="routine-picker-create" label={`Create "${f.query.trim()}"`} kind="fern" icon={<Plus size={18} color={c.onAccent} weight="bold" />} onPress={() => onCreate(f.query.trim(), picked)} style={{ alignSelf: "center" }} /> : null}</View>}
        renderItem={({ item }) => item.kind === "hdr"
          ? <Text variant="label" tone="secondary" weight="semibold" style={{ marginTop: 12, minHeight: 32 }} accessibilityRole="header">{item.title}</Text>
          : <ExerciseRow ex={item.ex} testPrefix="routine-pick" onPress={() => (onPickMany ? toggle(item.ex) : onPick(item.ex))}
              right={picked.some((x) => x.id === item.ex.id) ? <CheckCircle size={24} weight="fill" color={c.accentText} /> : null} />}
      />
      {onPickMany && picked.length ? (
        <View style={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: bottom + 8 }}>
          <Button testID="routine-picker-add" full label={`Add ${picked.length} exercise${picked.length === 1 ? "" : "s"}`} onPress={() => onPickMany(picked)} />
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}
