"use no memo";
import { DotsSixVertical } from "phosphor-react-native";
import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useTheme } from "../../theme";

/**
 * Fixed-row-height drag-to-reorder list (no virtualization; for short lists: folders, routines, exercises).
 * Drag the handle; rows shift live; `onReorder` gets the new key order on release.
 * a11y: each row's handle exposes increment/decrement actions ("Move up" / "Move down").
 */
export function DragList<T extends { key: string }>({ items, rowHeight = 56, render, onReorder, testPrefix = "drag" }: {
  items: T[]; rowHeight?: number; render: (item: T, i: number) => ReactNode; onReorder: (keys: string[]) => void; testPrefix?: string;
}) {
  const active = useSharedValue(-1);
  const over = useSharedValue(-1);
  const ty = useSharedValue(0);
  const n = items.length;
  const finish = (from: number, to: number) => {
    if (from === to || from < 0) return;
    const next = items.map((x) => x.key);
    const [m] = next.splice(from, 1);
    next.splice(to, 0, m!);
    onReorder(next);
  };
  const move = (i: number, d: number) => { const j = i + d; if (j >= 0 && j < n) finish(i, j); };
  return (
    <View style={{ height: n * rowHeight }}>
      {items.map((it, i) => (
        <Row key={it.key} i={i} n={n} h={rowHeight} active={active} over={over} ty={ty} onDone={finish} onMove={move} testID={`${testPrefix}-${it.key}`}>
          {render(it, i)}
        </Row>
      ))}
    </View>
  );
}

function Row({ i, n, h, active, over, ty, onDone, onMove, children, testID }: {
  i: number; n: number; h: number; active: ReturnType<typeof useSharedValue<number>>; over: ReturnType<typeof useSharedValue<number>>; ty: ReturnType<typeof useSharedValue<number>>;
  onDone: (from: number, to: number) => void; onMove: (i: number, d: number) => void; children: ReactNode; testID: string;
}) {
  const { c } = useTheme();
  const [lifted, setLifted] = useState(false);
  const pan = Gesture.Pan()
    .activateAfterLongPress(120)
    .onStart(() => { active.value = i; over.value = i; ty.value = 0; runOnJS(setLifted)(true); })
    .onUpdate((e) => {
      ty.value = e.translationY;
      over.value = Math.max(0, Math.min(n - 1, Math.round((i * h + e.translationY) / h)));
    })
    .onEnd(() => {
      const to = over.value;
      runOnJS(onDone)(i, to);
    })
    .onFinalize(() => { active.value = -1; over.value = -1; ty.value = 0; runOnJS(setLifted)(false); });
  const style = useAnimatedStyle(() => {
    let y = 0;
    if (active.value === i) y = ty.value;
    else if (active.value >= 0) {
      if (i > active.value && i <= over.value) y = -h;
      else if (i < active.value && i >= over.value) y = h;
    }
    return { transform: [{ translateY: active.value === i ? y : withTiming(y, { duration: 120 }) }], zIndex: active.value === i ? 10 : 0 };
  });
  return (
    <Animated.View style={[{ position: "absolute", top: i * h, left: 0, right: 0, height: h, flexDirection: "row", alignItems: "center", backgroundColor: lifted ? c.surface : "transparent", borderRadius: 12 }, style]}>
      <View style={{ flex: 1, minWidth: 0 }}>{children}</View>
      <GestureDetector gesture={pan}>
        <View testID={testID} accessible accessibilityRole="adjustable" accessibilityLabel="Reorder" accessibilityHint="Swipe up or down to move"
          accessibilityActions={[{ name: "increment", label: "Move down" }, { name: "decrement", label: "Move up" }]}
          onAccessibilityAction={(e) => onMove(i, e.nativeEvent.actionName === "increment" ? 1 : -1)}
          style={{ width: 48, height: h, alignItems: "center", justifyContent: "center" }}>
          <DotsSixVertical size={24} color={c.text2} />
        </View>
      </GestureDetector>
    </Animated.View>
  );
}
