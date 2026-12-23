"use no memo";
import * as Haptics from "expo-haptics";
import { memo, useLayoutEffect, useRef, useState } from "react";
import { View } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useTheme } from "../../theme";
import { Text } from "../../ui";
import { mark } from "../session/perf";

const SP = 14; // px per tick
const HALF = 26; // ticks each side of the anchor that are rendered

const Tape = memo(function Tape({ anchor, step, min, max, labelEvery, format, color, major: majorColor, mark, room }: {
  /** px from the middle to the edge; a label that would be cut there is left out. */ room: number;
  anchor: number; step: number; min: number; max: number; labelEvery: number; format?: (v: number) => string; color: string; major: string; mark: string;
}) {
  const every = Math.max(1, Math.round(labelEvery / step));
  const out = [];
  for (let o = -HALF; o <= HALF; o++) {
    const v = Math.round((anchor + o * step) * 1000) / 1000;
    if (v < min - 1e-9 || v > max + 1e-9) continue;
    const idx = Math.round(v / step);
    const major = idx % every === 0;
    const lens = Math.exp(-(((o * SP) / 34) ** 2)); // Gaussian pinned under the middle mark
    const h = (major ? 16 : 10) + Math.round(8 * lens);
    out.push(
      <View key={o} style={{ position: "absolute", left: "50%", marginLeft: o * SP - SP / 2, width: SP, height: "100%", alignItems: "center" }}>
        {major && Math.abs(o * SP) + 24 <= room ? <Text variant="caption" numberOfLines={1} style={{ position: "absolute", top: 0, width: 56, textAlign: "center", color: majorColor, fontVariant: ["tabular-nums"] }}>{format ? format(v) : String(v)}</Text> : null}
        <View style={{ marginTop: 22, width: 2, height: h, borderRadius: 2, backgroundColor: lens > 0.5 ? mark : color }} />
      </View>,
    );
  }
  return <>{out}</>;
});

/**
 * Drag ruler. The tape follows the finger on the UI thread (shared value, no React work while dragging);
 * the value commits to JS once per tick. Ticks are anchored to the value at drag start and re-anchored on release,
 * so there is no tape jump while React catches up. Horizontal-only pan: the sheet's own drag stays on its grab handle.
 */
export function Ruler({ value, step, min = 0, max, labelEvery, onChange, format }: {
  value: number; step: number; min?: number; max: number; labelEvery: number; onChange: (v: number) => void; format?: (v: number) => string;
}) {
  const { c } = useTheme();
  const tx = useSharedValue(0);
  const last = useSharedValue(0);
  const [anchor, setAnchor] = useState(value);
  const dragging = useRef(false);
  const [width, setWidth] = useState(0);
  const [moving, setMoving] = useState(false); // while dragging every label shows, or new ones would slide in blank
  const startRef = useRef(value);
  const valueRef = useRef(value);
  valueRef.current = value;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  // Re-anchor when the value changed from outside (stepper, pad, prefill) or after a drag settled.
  useLayoutEffect(() => { if (!dragging.current && anchor !== value) setAnchor(value); }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => { tx.value = 0; }, [anchor]); // eslint-disable-line react-hooks/exhaustive-deps

  const frames = useRef<{ raf: number; last: number; max: number; n: number; over: number }>({ raf: 0, last: 0, max: 0, n: 0, over: 0 });
  const watch = () => { const f = frames.current; const t = performance.now(); if (f.last) { const d = t - f.last; f.n++; if (d > f.max) f.max = d; if (d > 20) f.over++; } f.last = t; f.raf = requestAnimationFrame(watch); };
  const begin = () => { frames.current = { raf: 0, last: 0, max: 0, n: 0, over: 0 }; watch(); dragging.current = true; setMoving(true); startRef.current = valueRef.current; setAnchor(valueRef.current); };
  const emit = (n: number) => {
    const v = Math.round(Math.min(max, Math.max(min, startRef.current + n * step)) * 1000) / 1000;
    if (v !== valueRef.current) { Haptics.selectionAsync(); onChangeRef.current(v); }
  };
  const end = () => { const f = frames.current; cancelAnimationFrame(f.raf); if (f.n) mark(`ruler-drag js-frames=${f.n} max-gap=${f.max.toFixed(1)}ms gaps>20ms=${f.over}`, 0); dragging.current = false; setMoving(false); setAnchor(valueRef.current); };
  const pan = usePanGesture({
    activeOffsetX: [-6, 6],
    failOffsetY: [-24, 24],
    onBegin: () => { "worklet"; last.value = 0; runOnJS(begin)(); },
    onUpdate: (e) => {
      "worklet";
      tx.value = e.translationX;
      const n = -Math.round(e.translationX / SP);
      if (n !== last.value) { last.value = n; runOnJS(emit)(n); }
    },
    onFinalize: () => { "worklet"; tx.value = withTiming(-last.value * SP, { duration: 90 }); runOnJS(end)(); },
  });
  const tape = useAnimatedStyle(() => ({ transform: [{ translateX: tx.value }] }));
  return (
    <GestureDetector gesture={pan}>
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ flex: 1, height: 56, overflow: "hidden" }} accessible accessibilityRole="adjustable" accessibilityLabel="Ruler" accessibilityValue={{ text: format ? format(value) : String(value) }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(e) => onChange(Math.min(max, Math.max(min, value + (e.nativeEvent.actionName === "increment" ? step : -step) * Math.max(1, Math.round(labelEvery / step)))))}>
        <Animated.View style={[{ position: "absolute", left: 0, right: 0, top: 4, bottom: 0 }, tape]}>
          <Tape anchor={anchor} step={step} min={min} max={max} labelEvery={labelEvery} format={format} color={c.field} major={c.text2} mark={c.accentText} room={moving ? Infinity : width / 2} />
        </Animated.View>
        {/* the value is the big number above; this only marks the middle */}
        <View pointerEvents="none" style={{ position: "absolute", top: 24, left: "50%", marginLeft: -2, width: 4, height: 32, borderRadius: 2, backgroundColor: c.accent }} />
      </View>
    </GestureDetector>
  );
}
