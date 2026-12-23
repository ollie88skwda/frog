import * as Haptics from "expo-haptics";
import { CaretRight, DotsSixVertical, DotsThree } from "phosphor-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable, View, useWindowDimensions } from "react-native";
import { GestureDetector, GestureHandlerRootView, usePanGesture } from "react-native-gesture-handler";
import Animated, {
  runOnJS, scrollTo, useAnimatedRef, useAnimatedStyle, useFrameCallback, useScrollOffset, useSharedValue, withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useCall } from "../../engine";
import type { Id, SessionBlockView, SessionView } from "../../engine/types";
import { edge, hit, radius, useTheme } from "../../theme";
import { Button, confirmDestructive, IconButton, ListName, Sheet, Text } from "../../ui";
import { displayWeight, unitLabel } from "../history/format";

const EDGE = 64; // autoscroll zone (pt) at the top/bottom of the list viewport
const SPEED = 420; // autoscroll pt/s
const DETAILS_H = 56;
const DISCARD_H = 24 + 48;

function totals(b: SessionBlockView) {
  const planned = b.snapshot.plannedSets ?? (b.planned.length || 0);
  return { done: b.sets.length, total: Math.max(planned, b.sets.length) };
}

function subLine(b: SessionBlockView, v: SessionView) {
  const u = v.units.weight;
  const w = (kg: number | null) => (kg == null ? "BW" : `${displayWeight(kg, u)} ${unitLabel(u)}`);
  const { done, total } = totals(b);
  if (b.sets.length) {
    const top = b.sets[b.sets.length - 1]!;
    return `${done} × ${w(top.weightKg)}${top.reps != null ? ` × ${top.reps}` : ""}`;
  }
  const p = b.planned[0];
  if (p) return `${total} × ${w(p.weightKg)}${p.repsMin != null ? ` × ${p.repsMin}${p.repsMax != null && p.repsMax !== p.repsMin ? `-${p.repsMax}` : ""}` : ""}`;
  return total ? `${total} sets planned` : "No sets planned";
}

type Ctx = {
  n: number;
  /** Height of every row: equal, because the drag maths needs it. */
  row: number;
  slotOf: SharedValue<number[]>;
  active: SharedValue<number>;
  ty: SharedValue<number>;
  startY: SharedValue<number>;
  grab: SharedValue<number>;
  scroll0: SharedValue<number>;
  scrollY: SharedValue<number>;
};

function Row({ si, ctx, block, index, now, sub, onJump, onMenu, onDragStart, onDrop, onMove }: {
  si: number; ctx: Ctx; block: SessionBlockView; index: number; now: boolean; sub: string;
  onJump: () => void; onMenu: () => void; onDragStart: (name: string) => void; onDrop: (slots: number[]) => void; onMove: (d: -1 | 1) => void;
}) {
  const { c } = useTheme();
  const { slotOf, active, ty, startY, grab, scroll0, scrollY, n, row: ROW } = ctx;
  const { done, total } = totals(block);
  const complete = total > 0 && done >= total;
  const progress = complete ? "Done" : now ? "Now" : `${done} of ${total}`;
  const name = block.exercise.name;

  const pan = usePanGesture({
    activateAfterLongPress: 120,
    onActivate: (e) => {
      "worklet";
      const slot = slotOf.value[si] ?? si;
      active.value = si;
      startY.value = slot * ROW;
      ty.value = 0;
      grab.value = e.y;
      scroll0.value = scrollY.value;
      runOnJS(onDragStart)(name);
    },
    onUpdate: (e) => {
      "worklet";
      if (active.value === si) ty.value = e.translationY;
    },
    onFinalize: () => {
      "worklet";
      if (active.value === si) {
        active.value = -1;
        runOnJS(onDrop)(slotOf.value);
      }
    },
  });

  const style = useAnimatedStyle(() => {
    const lifted = active.value === si;
    const y = lifted
      ? Math.min(Math.max(startY.value + ty.value + (scrollY.value - scroll0.value), 0), (n - 1) * ROW)
      : withTiming((slotOf.value[si] ?? si) * ROW, { duration: 160 });
    return {
      transform: [{ translateY: y }, { scale: withTiming(lifted ? 1.02 : 1, { duration: 120 }) }],
      zIndex: lifted ? 20 : 1,
      shadowOpacity: withTiming(lifted ? 0.25 : 0, { duration: 120 }),
      elevation: lifted ? 8 : 0,
      backgroundColor: lifted ? c.surface : now ? c.accentSoft : "transparent",
      borderBottomColor: c.border,
    };
  });

  return (
    <Animated.View
      testID={`overview-row-${index}`}
      style={[{ position: "absolute", left: 0, right: 0, height: ROW, flexDirection: "row", alignItems: "center", gap: 8, borderBottomWidth: edge, shadowColor: "#000", shadowRadius: 12, shadowOffset: { width: 0, height: 4 } }, style]}
    >
      <GestureDetector gesture={pan}>
        <View
          testID={`overview-grip-${index}`}
          accessible accessibilityRole="adjustable" accessibilityLabel={`Reorder ${name}`}
          accessibilityActions={[{ name: "moveUp", label: "Move up" }, { name: "moveDown", label: "Move down" }]}
          onAccessibilityAction={(e) => onMove(e.nativeEvent.actionName === "moveUp" ? -1 : 1)}
          style={{ width: hit, height: ROW, alignItems: "center", justifyContent: "center" }}
        >
          <DotsSixVertical size={24} color={c.text2} />
        </View>
      </GestureDetector>
      <Pressable
        onPress={onJump} accessibilityRole="button"
        accessibilityLabel={`${name}, ${now ? "now, " : ""}set ${Math.min(done + 1, Math.max(total, 1))} of ${total}`}
        style={({ pressed }) => ({ flex: 1, height: ROW, flexDirection: "row", alignItems: "center", gap: 8, opacity: pressed ? 0.7 : 1 })}
      >
        <View style={{ flex: 1 }}>
          <ListName maxFontSizeMultiplier={1.35}>{name}</ListName>
          <Text variant="label" tone="secondary" weight="regular" numberOfLines={1} maxFontSizeMultiplier={1.35}>{sub}</Text>
        </View>
        <Text variant="label" tone={now && !complete ? "accent" : "secondary"} weight={now ? "semibold" : "medium"} style={{ fontVariant: ["tabular-nums"], flexShrink: 0 }} maxFontSizeMultiplier={1.35}>{progress}</Text>
      </Pressable>
      <IconButton icon={DotsThree} label={`${name} menu`} onPress={onMenu} testID={`overview-menu-${index}`} />
    </Animated.View>
  );
}

export function OverviewSheet({ visible, view, currentIndex, onClose, onJump, onAdd, onBlockMenu, onDetails, onDiscard }: {
  visible: boolean; view: SessionView; currentIndex: number;
  onClose(): void; onJump(i: number): void; onAdd(): void; onBlockMenu(blockId: Id): void; onDetails(): void; onDiscard(): void;
}) {
  const { c } = useTheme();
  const call = useCall();
  const { height, width, fontScale } = useWindowDimensions();
  const type = Math.min(fontScale, 1.35);
  const perLine = Math.max(8, Math.floor((width - 40 - 44 - 52 - 72 * type) / (9.6 * type)));
  const nameLines = Math.min(3, Math.max(1, ...view.blocks.map((b) => Math.ceil((b.exercise.name.length + 3) / perLine))));
  const ROW = Math.round((nameLines * 24 + 22) * type) + 24;
  const { bottom } = useSafeAreaInsets();

  const blocks = view.blocks;
  const sig = blocks.map((b) => b.id).join("|");
  const byId = useMemo(() => new Map(blocks.map((b) => [b.id, b])), [blocks]);

  // Stable render order (never reordered, so rows don't remount while dragging); `order` is the displayed order.
  const stableRef = useRef<Id[]>([]);
  const stable = useMemo(() => {
    const ids = blocks.map((b) => b.id);
    const keep = stableRef.current.filter((id) => ids.includes(id));
    const next = [...keep, ...ids.filter((id) => !keep.includes(id))];
    stableRef.current = next;
    return next;
  }, [sig]); // eslint-disable-line react-hooks/exhaustive-deps
  const [order, setOrder] = useState<Id[]>(() => blocks.map((b) => b.id));
  const n = stable.length;

  const slotOf = useSharedValue<number[]>(stable.map((id) => blocks.findIndex((b) => b.id === id)));
  const active = useSharedValue(-1);
  const ty = useSharedValue(0);
  const startY = useSharedValue(0);
  const grab = useSharedValue(0);
  const scroll0 = useSharedValue(0);
  const viewH = useSharedValue(0);
  const maxScroll = useSharedValue(0);
  const [dragName, setDragName] = useState<string | null>(null);

  const listH = Math.max(160, height * 0.85 - 270 - bottom);
  useEffect(() => {
    if (active.value >= 0) return;
    const ids = blocks.map((b) => b.id);
    setOrder(ids);
    slotOf.value = stable.map((id) => ids.indexOf(id));
  }, [sig]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { viewH.value = listH; maxScroll.value = Math.max(0, n * ROW + DETAILS_H + 8 + DISCARD_H - listH); }, [n, listH]); // eslint-disable-line react-hooks/exhaustive-deps

  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  const scrollY = useScrollOffset(scrollRef);

  useFrameCallback((f) => {
    "worklet";
    const a = active.value;
    if (a < 0) return;
    const dt = Math.min((f.timeSincePreviousFrame ?? 16) / 1000, 0.05);
    // Autoscroll: finger position inside the list viewport.
    const finger = startY.value + ty.value - scroll0.value + grab.value;
    let dy = 0;
    if (finger < EDGE) dy = -SPEED * dt * Math.min(1, (EDGE - finger) / EDGE + 0.25);
    else if (finger > viewH.value - EDGE) dy = SPEED * dt * Math.min(1, (finger - (viewH.value - EDGE)) / EDGE + 0.25);
    if (dy !== 0) {
      const next = Math.min(Math.max(scrollY.value + dy, 0), maxScroll.value);
      if (next !== scrollY.value) scrollTo(scrollRef, 0, next, false);
    }
    // Neighbour swap based on the dragged row's centre.
    const top = Math.min(Math.max(startY.value + ty.value + (scrollY.value - scroll0.value), 0), (n - 1) * ROW);
    const target = Math.min(n - 1, Math.max(0, Math.floor((top + ROW / 2) / ROW)));
    const cur = slotOf.value[a] ?? a;
    if (target !== cur) {
      const nx = slotOf.value.slice();
      const j = nx.indexOf(target);
      if (j >= 0) nx[j] = cur;
      nx[a] = target;
      slotOf.value = nx;
      runOnJS(Haptics.selectionAsync)();
    }
  });

  const commit = useCallback((slots: number[]) => {
    const next = [...stable].sort((a, b) => (slots[stable.indexOf(a)] ?? 0) - (slots[stable.indexOf(b)] ?? 0));
    setDragName(null);
    setOrder(next);
    if (next.join("|") === blocks.map((b) => b.id).join("|")) return;
    try {
      call("session.reorderBlocks", { sessionId: view.session.id, ids: next });
    } catch {
      const ids = blocks.map((b) => b.id);
      setOrder(ids);
      slotOf.value = stable.map((id) => ids.indexOf(id));
    }
  }, [stable, blocks, call, view.session.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const onDragStart = useCallback((name: string) => {
    setDragName(name);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  }, []);

  const move = useCallback((id: Id, d: -1 | 1) => {
    const i = order.indexOf(id);
    const j = i + d;
    if (i < 0 || j < 0 || j >= order.length) return;
    const next = order.slice();
    [next[i], next[j]] = [next[j]!, next[i]!];
    slotOf.value = stable.map((s) => next.indexOf(s));
    commit(slotOf.value);
  }, [order, stable, commit]); // eslint-disable-line react-hooks/exhaustive-deps

  const ctx: Ctx = { n, row: ROW, slotOf, active, ty, startY, grab, scroll0, scrollY };
  const currentId = blocks[currentIndex]?.id;

  // Superset cards: adjacent blocks sharing a non-null group.
  const cards = useMemo(() => {
    const out: { from: number; count: number }[] = [];
    let i = 0;
    while (i < order.length) {
      const g = byId.get(order[i]!)?.supersetGroup ?? null;
      let j = i + 1;
      if (g != null) while (j < order.length && byId.get(order[j]!)?.supersetGroup === g) j++;
      if (g != null && j - i > 1) out.push({ from: i, count: j - i });
      i = j;
    }
    return out;
  }, [order, byId]);

  const done = blocks.reduce((s, b) => s + b.sets.length, 0);
  const planned = blocks.reduce((s, b) => s + totals(b).total, 0);

  return (
    <Sheet visible={visible} onClose={onClose} title="All exercises">
      <GestureHandlerRootView style={{ gap: 12 }}>
        <Text variant="label" weight="regular" tone="secondary" maxFontSizeMultiplier={1.35} numberOfLines={dragName ? 2 : undefined}>
          {dragName ? `Moving ${dragName}` : `${done} of ${planned} sets done. Tap one to go to it, hold the dots to move it.`}
        </Text>
        <Animated.ScrollView ref={scrollRef} style={{ maxHeight: listH, flexGrow: 0 }} scrollEventThrottle={16} onLayout={(e) => { viewH.value = e.nativeEvent.layout.height; }}>
          <View style={{ height: n * ROW }}>
            {dragName ? null : cards.map((cd) => (
              <View key={cd.from} pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: cd.from * ROW, height: cd.count * ROW, borderRadius: radius.lg, backgroundColor: c.subtle }}>
                <Text variant="caption" tone="secondary" weight="semibold" style={{ position: "absolute", right: 120, top: 2, lineHeight: 16, letterSpacing: 0.6 }}>SUPERSET</Text>
              </View>
            ))}
            {stable.map((id, si) => {
              const b = byId.get(id);
              if (!b) return null;
              const index = order.indexOf(id);
              return (
                <Row
                  key={id} si={si} ctx={ctx} block={b} index={index} now={id === currentId} sub={subLine(b, view)}
                  onJump={() => { onJump(index); onClose(); }}
                  onMenu={() => onBlockMenu(id)}
                  onDragStart={onDragStart} onDrop={commit} onMove={(d) => move(id, d)}
                />
              );
            })}
          </View>
          <Pressable
            onPress={onDetails} accessibilityRole="button" accessibilityLabel="Workout details"
            style={({ pressed }) => ({ height: DETAILS_H, marginTop: 8, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderRadius: radius.lg, borderWidth: edge, borderColor: c.border, backgroundColor: pressed ? c.hover : c.surface })}
          >
            <Text variant="bodyStrong">Workout details</Text>
            <CaretRight size={20} color={c.text2} />
          </Pressable>
          <Button testID="session-discard" label="Discard workout" kind="danger" full onPress={() => confirmDestructive({ title: "Discard this workout?", message: done ? `${done} logged ${done === 1 ? "set" : "sets"} will be deleted.` : undefined, action: "Discard workout", onConfirm: onDiscard })} style={{ marginTop: 24 }} />
        </Animated.ScrollView>
        <Button testID="session-add-exercise" label="Add exercise" kind="ghost" full onPress={onAdd} />
      </GestureHandlerRootView>
    </Sheet>
  );
}
