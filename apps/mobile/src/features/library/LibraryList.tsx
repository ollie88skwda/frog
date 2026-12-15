"use no memo";
import { useRouter } from "expo-router";
import { MagnifyingGlass, Plus, Star } from "phosphor-react-native";
import { memo, useCallback, useDeferredValue, useMemo, useState, type ReactElement } from "react";
import { FlatList, Pressable, ScrollView, TextInput, View } from "react-native";
import { useEngine, type ExerciseListFilter, type ExerciseListItem } from "../../engine";
import { fontFamily, radius, useTheme } from "../../theme";
import { Button, Chip, EmptyState, Text } from "../../ui";
import { equipLabel, EQUIPMENT, MUSCLES, muscleLabel, REGIONS } from "./taxonomy";

type Item = { kind: "hdr"; key: string; title: string } | { kind: "ex"; key: string; ex: ExerciseListItem };

export const ExerciseRow = memo(function ExerciseRow({ ex, onPress, right, testPrefix = "exercise-row" }: { ex: ExerciseListItem; onPress: (id: string) => void; right?: React.ReactNode; testPrefix?: string }) {
  const { c } = useTheme();
  const primary = ex.muscleTargets.find((m) => m.role === "primary")?.muscle;
  const sub = [primary ? muscleLabel(primary) : null, equipLabel(ex.equipment) || null].filter(Boolean).join(" · ");
  return (
    <Pressable testID={`${testPrefix}-${ex.id}`} accessibilityRole="button" accessibilityLabel={`${ex.name}${sub ? `, ${sub}` : ""}`} onPress={() => onPress(ex.id)}
      style={({ pressed }) => [{ minHeight: 56, flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8, paddingHorizontal: 4, borderRadius: radius.md }, pressed && { backgroundColor: c.hover }]}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="bodyStrong" numberOfLines={1}>{ex.name}</Text>
        {sub ? <Text variant="label" tone="secondary" numberOfLines={1}>{sub}</Text> : null}
      </View>
      {ex.isCustom ? <Text variant="caption" tone="accent" weight="semibold">CUSTOM</Text> : null}
      {ex.favorite ? <Star size={18} weight="fill" color={c.accentText} /> : null}
      {right}
    </Pressable>
  );
});

/** Search + filter bar shared by Library and the exercise picker. */
export function useExerciseFilter(initialQuery = "") {
  const [query, setQuery] = useState(initialQuery);
  const [region, setRegion] = useState<string | null>(null);
  const [muscle, setMuscle] = useState<string | null>(null);
  const [equipment, setEquipment] = useState<string | null>(null);
  const [favoritesOnly, setFav] = useState(false);
  const [customOnly, setCustom] = useState(false);
  const dq = useDeferredValue(query);
  const filter = useMemo<ExerciseListFilter>(() => ({
    query: dq.trim() || undefined, muscle: muscle ?? undefined, equipment: equipment ?? undefined, favoritesOnly: favoritesOnly || undefined, customOnly: customOnly || undefined, limit: 1000,
  }), [dq, muscle, equipment, favoritesOnly, customOnly]);
  const active = !!(dq.trim() || muscle || equipment || favoritesOnly || customOnly);
  return { query, setQuery, region, setRegion, muscle, setMuscle, equipment, setEquipment, favoritesOnly, setFav, customOnly, setCustom, filter, active };
}
export type ExerciseFilterState = ReturnType<typeof useExerciseFilter>;

export function FilterBar({ f, searchID = "library-search", autoFocus }: { f: ExerciseFilterState; searchID?: string; autoFocus?: boolean }) {
  const { c } = useTheme();
  const muscles = f.region ? MUSCLES.filter((m) => m.region === f.region) : [];
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 48, borderRadius: radius.md, backgroundColor: c.hover, paddingHorizontal: 12 }}>
        <MagnifyingGlass size={22} color={c.text2} />
        <TextInput testID={searchID} accessibilityLabel="Search exercises" value={f.query} onChangeText={f.setQuery} placeholder="Search exercises" placeholderTextColor={c.text2} autoCorrect={false} autoCapitalize="none" clearButtonMode="while-editing" autoFocus={autoFocus}
          selectionColor={c.accentText} style={{ flex: 1, minHeight: 48, fontSize: 17, fontFamily: fontFamily.regular, color: c.text }} />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        <Chip label="Favorites" selected={f.favoritesOnly} onPress={() => f.setFav(!f.favoritesOnly)} />
        <Chip label="Custom" selected={f.customOnly} onPress={() => f.setCustom(!f.customOnly)} />
        {REGIONS.map((r) => <Chip key={r.key} label={r.label} selected={f.region === r.key} onPress={() => { f.setRegion(f.region === r.key ? null : r.key); f.setMuscle(null); }} />)}
      </ScrollView>
      {muscles.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {muscles.map((m) => <Chip key={m.key} label={m.label} selected={f.muscle === m.key} onPress={() => f.setMuscle(f.muscle === m.key ? null : m.key)} />)}
        </ScrollView>
      ) : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {EQUIPMENT.map((e) => <Chip key={e.key} label={e.label} selected={f.equipment === e.key} onPress={() => f.setEquipment(f.equipment === e.key ? null : e.key)} />)}
      </ScrollView>
    </View>
  );
}

/** Default browse (no filter): Recent, Favorites, then A-Z. With a filter/query: flat results. */
export function buildItems(list: ExerciseListItem[], active: boolean): Item[] {
  const sorted = [...list].sort((a, b) => a.name.localeCompare(b.name));
  if (active) return sorted.map((ex) => ({ kind: "ex", key: ex.id, ex }));
  const recent = list.filter((e) => e.recentRank != null).sort((a, b) => a.recentRank! - b.recentRank!).slice(0, 8);
  const fav = sorted.filter((e) => e.favorite);
  const out: Item[] = [];
  if (recent.length) { out.push({ kind: "hdr", key: "h-recent", title: "Recent" }); recent.forEach((ex) => out.push({ kind: "ex", key: `r-${ex.id}`, ex })); }
  if (fav.length) { out.push({ kind: "hdr", key: "h-fav", title: "Favorites" }); fav.forEach((ex) => out.push({ kind: "ex", key: `f-${ex.id}`, ex })); }
  out.push({ kind: "hdr", key: "h-all", title: `All exercises (${sorted.length})` });
  sorted.forEach((ex) => out.push({ kind: "ex", key: ex.id, ex }));
  return out;
}

export function LibraryList({ header, pad }: { header: ReactElement; pad: { paddingTop: number; paddingHorizontal: number } }) {
  const { c } = useTheme();
  const router = useRouter();
  const f = useExerciseFilter();
  const list = useEngine("exercise.list", { filter: f.filter }).data ?? [];
  const items = useMemo(() => buildItems(list, f.active), [list, f.active]);
  const open = useCallback((id: string) => router.push(`/exercises/${id}`), [router]);
  const bar = useMemo(() => (
    <View style={{ gap: 12 }}>
      {header}
      <Button testID="exercise-create" label="New exercise" kind="ink" icon={<Plus size={18} color={c.onAction} weight="bold" />} onPress={() => router.push("/exercises/edit")} />
      <FilterBar f={f} />
    </View>
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ), [c, header, f.query, f.region, f.muscle, f.equipment, f.favoritesOnly, f.customOnly]);
  return (
    <FlatList
      testID="screen-plan-scroll" data={items} keyExtractor={(i) => i.key} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      initialNumToRender={14} windowSize={9} maxToRenderPerBatch={16} removeClippedSubviews
      contentContainerStyle={{ ...pad, paddingBottom: 32 }}
      ListHeaderComponent={bar}
      ListEmptyComponent={<EmptyState title={f.active ? "No exercises match" : "No exercises yet"} body={f.active ? "Try a shorter name or clear a filter." : "Add your first above."} />}
      renderItem={({ item }) => item.kind === "hdr"
        ? <Text variant="label" tone="secondary" weight="semibold" style={{ marginTop: 12, minHeight: 32 }} accessibilityRole="header">{item.title}</Text>
        : <ExerciseRow ex={item.ex} onPress={open} />}
    />
  );
}
