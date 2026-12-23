"use no memo";
import { useRouter } from "expo-router";
import { CaretDown, CaretUp, MagnifyingGlass, Star } from "phosphor-react-native";
import { memo, useCallback, useDeferredValue, useMemo, useState } from "react";
import { FlatList, Keyboard, Pressable, ScrollView, TextInput, View } from "react-native";
import { useEngine, type ExerciseListFilter, type ExerciseListItem } from "../../engine";
import { edge, fontFamily, radius, TAB_BAR_CLEAR, useTheme } from "../../theme";
import { Button, Chip, EmptyState, Sheet, Text, TextField, useToast } from "../../ui";
import { useCall } from "../../engine";
import { InfoTip } from "../lessons/InfoTip";
import { MenuRow, useAttempt } from "../plan/parts";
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
  /** The engine filters by one muscle; a whole body area is narrowed here. */
  const inRegion = useCallback((l: ExerciseListItem[]) => (region && !muscle ? l.filter((e) => MUSCLES.find((m) => m.key === e.muscleTargets[0]?.muscle)?.region === region) : l), [region, muscle]);
  const active = !!(dq.trim() || region || muscle || equipment || favoritesOnly || customOnly);
  return { query, setQuery, region, setRegion, muscle, setMuscle, equipment, setEquipment, favoritesOnly, setFav, customOnly, setCustom, filter, inRegion, active };
}
export type ExerciseFilterState = ReturnType<typeof useExerciseFilter>;

/** Search, then one filter row. Muscle and Equipment open their choices in place (a sheet cannot open over the full-screen picker). */
export function FilterBar({ f, searchID = "library-search", autoFocus, tip }: { f: ExerciseFilterState; searchID?: string; autoFocus?: boolean; tip?: boolean }) {
  const { c } = useTheme();
  const [panel, setPanel] = useState<null | "muscle" | "equipment">(null);
  const muscleOn = f.muscle ? muscleLabel(f.muscle) : f.region ? REGIONS.find((r) => r.key === f.region)!.label : null;
  const toggle = (p: "muscle" | "equipment") => { Keyboard.dismiss(); setPanel(panel === p ? null : p); };
  const caret = (p: "muscle" | "equipment") => (panel === p ? <CaretUp size={16} color={c.text2} /> : <CaretDown size={16} color={c.text2} />);
  const wrap = { flexDirection: "row", flexWrap: "wrap", gap: 8 } as const;
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 48, borderRadius: radius.md, backgroundColor: c.hover, paddingHorizontal: 12 }}>
        <MagnifyingGlass size={22} color={c.text2} />
        <TextInput testID={searchID} accessibilityLabel="Search exercises" value={f.query} onChangeText={f.setQuery} onFocus={() => setPanel(null)} placeholder="Search exercises" placeholderTextColor={c.text2} autoCorrect={false} autoCapitalize="none" clearButtonMode="while-editing" autoFocus={autoFocus}
          selectionColor={c.accentText} style={{ flex: 1, minHeight: 48, fontSize: 17, fontFamily: fontFamily.regular, color: c.text }} />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8 }}>
        <Chip label={muscleOn ?? "Muscle"} selected={!!muscleOn} icon={caret("muscle")} onPress={() => toggle("muscle")} />
        <Chip label={f.equipment ? equipLabel(f.equipment) : "Equipment"} selected={!!f.equipment} icon={caret("equipment")} onPress={() => toggle("equipment")} />
        <Chip label="Favorites" selected={f.favoritesOnly} onPress={() => f.setFav(!f.favoritesOnly)} />
        <Chip label="Custom" selected={f.customOnly} onPress={() => f.setCustom(!f.customOnly)} />
      </ScrollView>
      {panel === "muscle" ? (
        <View testID="filter-muscle" style={{ gap: 12, padding: 12, borderRadius: radius.lg, borderWidth: edge, borderColor: c.border, backgroundColor: c.surface }}>
          <View style={wrap}>
            {REGIONS.map((r) => <Chip key={r.key} label={r.label} selected={f.region === r.key} onPress={() => { const on = f.region === r.key; f.setRegion(on ? null : r.key); f.setMuscle(null); }} />)}
          </View>
          {f.region ? (
            <View style={wrap}>
              {MUSCLES.filter((m) => m.region === f.region).map((m) => <Chip key={m.key} label={m.label} selected={f.muscle === m.key} onPress={() => { f.setMuscle(f.muscle === m.key ? null : m.key); setPanel(null); }} />)}
            </View>
          ) : null}
          {tip ? <View style={{ alignSelf: "flex-start", marginVertical: -8 }}><InfoTip id="quality" /></View> : null}
        </View>
      ) : null}
      {panel === "equipment" ? (
        <View testID="filter-equipment" style={{ ...wrap, padding: 12, borderRadius: radius.lg, borderWidth: edge, borderColor: c.border, backgroundColor: c.surface }}>
          {EQUIPMENT.map((e) => <Chip key={e.key} label={e.label} selected={f.equipment === e.key} onPress={() => { f.setEquipment(f.equipment === e.key ? null : e.key); setPanel(null); }} />)}
        </View>
      ) : null}
    </View>
  );
}

/** Default browse (no filter): Recent, Favorites, then A-Z. With a filter/query: flat results. */
export type GroupBy = "flat" | "region" | "muscle";
export function buildItems(list: ExerciseListItem[], active: boolean, group: GroupBy = "flat"): Item[] {
  const sorted = [...list].sort((a, b) => a.name.localeCompare(b.name));
  if (!active && group !== "flat") {
    const keyOf = (e: ExerciseListItem) => { const m = e.muscleTargets.find((x) => x.role === "primary")?.muscle; return m ? (group === "muscle" ? muscleLabel(m) : (REGIONS.find((r) => r.key === MUSCLES.find((x) => x.key === m)?.region)?.label ?? "Other")) : "Other"; };
    const by = new Map<string, ExerciseListItem[]>();
    for (const e of sorted) by.set(keyOf(e), [...(by.get(keyOf(e)) ?? []), e]);
    const out: Item[] = [];
    [...by.keys()].sort((a, b) => (a === "Other" ? 1 : b === "Other" ? -1 : a.localeCompare(b))).forEach((k) => { out.push({ kind: "hdr", key: `g-${k}`, title: `${k} (${by.get(k)!.length})` }); by.get(k)!.forEach((ex) => out.push({ kind: "ex", key: `g-${k}-${ex.id}`, ex })); });
    return out;
  }
  if (active) return sorted.map((ex) => ({ kind: "ex", key: ex.id, ex }));
  const recent = list.filter((e) => e.recentRank != null).sort((a, b) => a.recentRank! - b.recentRank!).slice(0, 8);
  // a favourite already under Recent is not listed again right below it
  const fav = sorted.filter((e) => e.favorite && !recent.includes(e));
  const out: Item[] = [];
  if (recent.length) { out.push({ kind: "hdr", key: "h-recent", title: "Recent" }); recent.forEach((ex) => out.push({ kind: "ex", key: `r-${ex.id}`, ex })); }
  if (fav.length) { out.push({ kind: "hdr", key: "h-fav", title: "Favorites" }); fav.forEach((ex) => out.push({ kind: "ex", key: `f-${ex.id}`, ex })); }
  out.push({ kind: "hdr", key: "h-all", title: `All exercises (${sorted.length})` });
  sorted.forEach((ex) => out.push({ kind: "ex", key: ex.id, ex }));
  return out;
}

export function LibraryList({ menu, onCloseMenu }: { menu: boolean; onCloseMenu: () => void }) {
  const router = useRouter();
  const f = useExerciseFilter();
  const list = useEngine("exercise.list", { filter: f.filter }).data ?? [];
  const pref = useEngine("prefs.get", {}).data?.exerciseGrouping ?? null;
  const [group, setGroup] = useState<GroupBy>("flat");
  const [bulk, setBulk] = useState(false);
  const [best, setBest] = useState(false);
  const { inRegion } = f;
  const items = useMemo(() => buildItems(inRegion(list), f.active, group), [list, inRegion, f.active, group]);
  const open = useCallback((id: string) => router.push(`/exercises/${id}`), [router]);
  return (<>
    <View style={{ paddingHorizontal: 20, paddingBottom: 4 }}><FilterBar f={f} tip /></View>
    <FlatList
      testID="screen-plan-scroll" style={{ flex: 1 }} data={items} keyExtractor={(i) => i.key} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets
      initialNumToRender={14} windowSize={9} maxToRenderPerBatch={16} removeClippedSubviews
      contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 32 + TAB_BAR_CLEAR }}
      ListEmptyComponent={<EmptyState title={f.active ? "No exercises match" : "No exercises yet"} body={f.active ? "Try a shorter name or clear a filter." : "Add your first with +."} />}
      renderItem={({ item }) => item.kind === "hdr"
        ? <Text variant="label" tone="secondary" weight="semibold" style={{ marginTop: 12, minHeight: 32 }} accessibilityRole="header">{item.title}</Text>
        : <ExerciseRow ex={item.ex} onPress={open} />}
    />
    <Sheet visible={menu} onClose={onCloseMenu} title="Library">
      <View testID="library-group-toggle" style={{ gap: 8 }}>
        <Text variant="label" tone="secondary" weight="semibold">Group the list by</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {([["flat", "Recent and A to Z"], ["region", "Body area"], ["muscle", "Muscle"]] as const).map(([k, label]) => <Chip key={k} label={label} selected={group === k} onPress={() => { setGroup(k); onCloseMenu(); }} />)}
        </View>
        {pref ? <Text variant="caption" tone="secondary">Your default in Settings: {pref === "region" ? "body area" : "movement"}</Text> : null}
      </View>
      <View>
        <MenuRow label="Machines" sub="Your gym's machines and their settings" onPress={() => { onCloseMenu(); router.push("/machines"); }} />
        <MenuRow label="What you track" sub="Sleep, stress and your own fields" onPress={() => { onCloseMenu(); router.push("/metrics"); }} />
        <MenuRow label="Find the best for a muscle" onPress={() => { onCloseMenu(); setBest(true); }} />
        <MenuRow label="Add several exercises" onPress={() => { onCloseMenu(); setBulk(true); }} />
      </View>
    </Sheet>
    <BulkAddSheet visible={bulk} onClose={() => setBulk(false)} existing={list.map((e) => e.name)} />
    <BestForSheet visible={best} onClose={() => setBest(false)} onOpen={(id) => { setBest(false); open(id); }} />
  </>);
}

function BulkAddSheet({ visible, onClose, existing }: { visible: boolean; onClose: () => void; existing: string[] }) {
  const call = useCall();
  const toast = useToast();
  const attempt = useAttempt();
  const [text, setText] = useState("");
  const names = useMemo(() => [...new Set(text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean))].slice(0, 100), [text]);
  const have = new Set(existing.map((n) => n.toLowerCase()));
  const dups = names.filter((n) => have.has(n.toLowerCase()));
  const add = () => {
    const todo = names.filter((n) => !have.has(n.toLowerCase()));
    const ok = attempt(() => { todo.forEach((name) => call("exercise.create", { input: { name, exerciseType: "weight_reps", equipment: null, muscleTargets: null, laterality: "bilateral" } })); return true; }, "Couldn't add them.");
    if (ok) { toast(`Added ${todo.length} exercise${todo.length === 1 ? "" : "s"}`); setText(""); onClose(); }
  };
  return (
    <Sheet visible={visible} onClose={onClose} title="Add several exercises">
      <View testID="bulk-add-sheet" style={{ gap: 12 }}>
        <TextField testID="bulk-add-text" label="One exercise per line" value={text} onChangeText={setText} multiline style={{ minHeight: 140, textAlignVertical: "top" }} autoCorrect={false} />
        {dups.length ? <Text variant="label" tone="attn">{dups.length} already in your library and will be skipped: {dups.slice(0, 3).join(", ")}{dups.length > 3 ? "…" : ""}</Text> : null}
        <Button testID="bulk-add-confirm" label={`Add ${names.length - dups.length}`} kind="fern" full disabled={names.length - dups.length <= 0} onPress={add} />
      </View>
    </Sheet>
  );
}

function BestForSheet({ visible, onClose, onOpen }: { visible: boolean; onClose: () => void; onOpen: (id: string) => void }) {
  const [muscle, setMuscle] = useState<string | null>(null);
  const list = useEngine("exercise.list", { filter: { muscle: muscle ?? undefined, limit: 1000 } }).data ?? [];
  const top = useMemo(() => (muscle ? [...list].sort((a, b) => (Number(b.favorite) - Number(a.favorite)) || ((a.recentRank ?? 1e9) - (b.recentRank ?? 1e9)) || a.name.localeCompare(b.name)).slice(0, 6) : []), [list, muscle]);
  return (
    <Sheet visible={visible} onClose={onClose} title="Best for a muscle">
      <View testID="best-for-sheet" style={{ gap: 8 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {MUSCLES.map((m) => <Chip key={m.key} label={m.label} selected={muscle === m.key} onPress={() => setMuscle(m.key)} />)}
        </ScrollView>
        {muscle ? top.map((e) => <ExerciseRow key={e.id} ex={e} testPrefix="best-for" onPress={onOpen} />) : <Text tone="secondary">Pick a muscle. Favorites and recently used come first.</Text>}
      </View>
    </Sheet>
  );
}
