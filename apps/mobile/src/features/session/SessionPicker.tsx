"use no memo";
import { Plus, X } from "phosphor-react-native";
import { useMemo } from "react";
import { FlatList, Modal, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useEngine, type ExerciseListItem } from "../../engine";
import { radius, useTheme } from "../../theme";
import { Button, EmptyState, IconButton, Text, ToastHost, useModalGate } from "../../ui";
import { buildItems, FilterBar, useExerciseFilter } from "../library/LibraryList";
import { equipLabel, muscleLabel } from "../library/taxonomy";

/** Full-height exercise picker for Add / Swap in the session. Same filter + sections as the Library; own testIDs for the e2e flows. */
export function SessionPicker({ visible, title, exclude, onPick, onCreate, onClose }: {
  visible: boolean; title: string; exclude?: string[]; onPick: (e: ExerciseListItem) => void; onCreate: (name: string) => void; onClose: () => void;
}) {
  const gated = useModalGate(visible);
  return (
    <Modal visible={gated} animationType="slide" onRequestClose={onClose} presentationStyle="fullScreen">
      {visible ? <Inner {...{ title, exclude, onPick, onCreate, onClose }} /> : null}
    </Modal>
  );
}

function Inner({ title, exclude, onPick, onCreate, onClose }: { title: string; exclude?: string[]; onPick: (e: ExerciseListItem) => void; onCreate: (n: string) => void; onClose: () => void }) {
  const { c } = useTheme();
  const { top, bottom } = useSafeAreaInsets();
  const f = useExerciseFilter("");
  const list = useEngine("exercise.list", { filter: f.filter }).data ?? [];
  const { inRegion } = f;
  const items = useMemo(() => buildItems(inRegion(exclude ? list.filter((e) => !exclude.includes(e.id)) : list), f.active, "flat", f.filter.query), [list, inRegion, f.active, f.filter.query, exclude]);
  let n = -1;
  return (
    <View testID="session-picker" style={{ flex: 1, backgroundColor: c.bg, paddingTop: top + 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 20, gap: 8, minHeight: 48, paddingBottom: 8 }}>
        <Text variant="heading" accessibilityRole="header" style={{ flex: 1 }}>{title}</Text>
        <IconButton testID="picker-close" icon={X} label="Close" onPress={onClose} />
      </View>
      <ToastHost inline style={{ marginHorizontal: 20, marginBottom: 8 }} />
      <View style={{ paddingHorizontal: 20, paddingBottom: 8 }}><FilterBar f={f} searchID="picker-search" /></View>
      <FlatList
        data={items} keyExtractor={(i) => i.key} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets initialNumToRender={14} windowSize={9}
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: bottom + 24 }}
        ListEmptyComponent={<View><EmptyState title="No exercises match" body="Try a shorter name or clear a filter." />{f.query.trim() ? <Button testID="picker-create" label={`Create "${f.query.trim()}"`} kind="fern" icon={<Plus size={18} color={c.onAccent} weight="bold" />} onPress={() => onCreate(f.query.trim())} style={{ alignSelf: "center" }} /> : null}</View>}
        ListFooterComponent={<>{f.query.trim() && items.length ? <Button testID="picker-create" label={`Create "${f.query.trim()}"`} kind="ghost" onPress={() => onCreate(f.query.trim())} style={{ marginTop: 12 }} /> : null}</>}
        renderItem={({ item }) => {
          if (item.kind === "hdr") return <Text variant="label" tone="secondary" weight="semibold" style={{ marginTop: 12, minHeight: 32 }} accessibilityRole="header">{item.title}</Text>;
          n += 1;
          const ex = item.ex;
          const primary = ex.muscleTargets.find((m) => m.role === "primary")?.muscle;
          const sub = [primary ? muscleLabel(primary) : null, equipLabel(ex.equipment) || null].filter(Boolean).join(" · ");
          return (
            <Pressable testID={`picker-row-${n}`} accessibilityRole="button" accessibilityLabel={`${ex.name}${sub ? `, ${sub}` : ""}`} onPress={() => onPick(ex)}
              style={({ pressed }) => [{ minHeight: 56, justifyContent: "center", paddingVertical: 8, paddingHorizontal: 4, borderRadius: radius.md }, pressed && { backgroundColor: c.hover }]}>
              <Text variant="bodyStrong" numberOfLines={1}>{ex.name}</Text>
              {sub ? <Text variant="label" tone="secondary" numberOfLines={1}>{sub}</Text> : null}
            </Pressable>
          );
        }}
      />
    </View>
  );
}
