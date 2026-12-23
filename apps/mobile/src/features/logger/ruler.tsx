"use no memo";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import { memo, useEffect, useRef, useState } from "react";
import { TextInput, useWindowDimensions, View } from "react-native";
import { GestureDetector, usePanGesture, useSimultaneousGestures, useTapGesture } from "react-native-gesture-handler";
import Animated, { cancelAnimation, type SharedValue, useAnimatedProps, useAnimatedReaction, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { fontFamily, useTheme } from "../../theme";
import { clamp, coastEase, coastMs, digitsWidth, releaseVelocity, rulerText, type Sample, settleTarget, slotIndex, snapToStep, stepBy } from "./drum";

// The website's Drum tape ruler (apps/web/src/components/session/ruler.tsx): same sizes,
// colours and feel. The tape lives in shared values and recycled views, so dragging and
// coasting never render React; React only hears about a new step.

const PILL_W = 84;
const PILL_H = 44;
const PILL_R = 12;
const GAP = 8; // pill row to tape strip; ticks never cross it
const BAND = 3;
const LENS_R = 34;
const GROW = 8;
const TINT = 0.85;
export const RULER_HEIGHT = PILL_H + GAP + BAND + 11 + GROW + 12;
const TICK_TOP = PILL_H + GAP + BAND;
const TICK_MAX = 11 + GROW;
const FADE = 0.14; // soft end fades, share of the width
const TAP_MS = 350;
const TAP_PX = 4;
const BUZZ_MS = 45; // between haptic ticks while coasting
const SEND_MS = 100; // between React updates while coasting

const Input = Animated.createAnimatedComponent(TextInput);

/** `a` with `t` of `b` over it; both #rrggbb. */
function mix(a: string, b: string, t: number) {
  "worklet";
  let out = "#";
  for (let i = 1; i < 6; i += 2) {
    const n = Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t);
    out += (n < 16 ? "0" : "") + n.toString(16);
  }
  return out;
}

function edgeFade(x: number, w: number) {
  "worklet";
  return clamp(Math.min(x, w - x) / (w * FADE), 0, 1);
}

type TapeProps = { pos: SharedValue<number>; width: number; step: number; pps: number; labelEvery: number; min: number; max: number };

const Tick = memo(function Tick({ slot, n, pos, width, step, pps, labelEvery, min, max, label, minor, accent }: TapeProps & { slot: number; n: number; label: string; minor: string; accent: string }) {
  const style = useAnimatedStyle(() => {
    const c = pos.value / step;
    const k = slotIndex(c, slot, n);
    const v = k * step;
    const x = width / 2 + (k - c) * pps;
    const d = (x - width / 2) / LENS_R;
    const lens = Math.exp(-d * d);
    const isLab = k % labelEvery === 0;
    const isMid = !isLab && labelEvery % 2 === 0 && k % (labelEvery / 2) === 0;
    const h = (isLab ? 11 : isMid ? 8 : 5) + lens * GROW;
    const w = isLab || lens > 0.5 ? 2 : 1.5;
    const t = Math.round(lens * TINT * 16) / 16;
    return {
      opacity: v < min - 1e-9 || v > max + 1e-9 ? 0 : edgeFade(x, width),
      backgroundColor: mix(isLab ? label : minor, accent, t),
      transform: [{ translateX: x - 1 }, { scaleX: w / 2 }, { scaleY: h / TICK_MAX }],
    };
  });
  return <Animated.View style={[{ position: "absolute", left: 0, top: TICK_TOP, width: 2, height: TICK_MAX, transformOrigin: "top" }, style]} />;
});

/** A number beside the pill; it fades by its near edge so a wide one never tucks under. */
const Label = memo(function Label({ slot, n, pos, width, step, pps, labelEvery, min, max, plusAt, pill, color }: TapeProps & { slot: number; n: number; plusAt?: number; pill: SharedValue<number>; color: string }) {
  const value = () => {
    "worklet";
    return slotIndex(pos.value / (step * labelEvery), slot, n) * labelEvery * step;
  };
  const style = useAnimatedStyle(() => {
    const v = value();
    const x = width / 2 + ((v - pos.value) / step) * pps;
    const dc = Math.abs(x - width / 2);
    const half = digitsWidth(rulerText(v, plusAt), 15) / 2;
    const room = dc - half - pill.value / 2 - 2;
    const hidden = v < min - 1e-9 || v > max + 1e-9 || dc <= pill.value / 2 + 4;
    // a number the edge would cut goes entirely: a cut "107.5" reads as 107
    const inside = clamp((Math.min(x, width - x) - half) / 6, 0, 1);
    return { opacity: hidden ? 0 : clamp((room + 2) / 8, 0, 1) * edgeFade(x, width) * inside, transform: [{ translateX: x - 28 }] };
  });
  const props = useAnimatedProps(() => ({ text: rulerText(value(), plusAt) }) as object);
  const [first] = useState(() => rulerText(value(), plusAt));
  return (
    <Input editable={false} allowFontScaling={false} animatedProps={props} defaultValue={first}
      style={[{ position: "absolute", left: 0, top: PILL_H / 2 - 9, width: 56, height: 20, padding: 0, textAlign: "center", fontSize: 15, fontFamily: fontFamily.medium, fontVariant: ["tabular-nums"], color }, style]} />
  );
});

export type RulerProps = {
  /** null = empty; the tape then rests on `rest`. */
  value: number | null;
  rest: number;
  min: number;
  max: number;
  /** One mark, and what one move lands on (5 lb, 2.5 kg, 1 rep). A number every `labelEvery` marks, `pps` px apart. */
  step: number;
  pps: number;
  labelEvery: number;
  /** Last time's value: a hollow ring under its mark. */
  ghost?: number | null;
  /** Values from here up read "5+". */
  plusAt?: number;
  label: string;
  onChange: (v: number) => void;
  /** A clean tap on the tape: keep it, next value. */
  onTap?: () => void;
  /** A tap on the pill: type it instead. */
  onPillPress?: () => void;
  testID?: string;
};

export function Ruler({ value, rest, min, max, step, pps, labelEvery, ghost, plusAt, label, onChange, onTap, onPillPress, testID }: RulerProps) {
  const { c } = useTheme();
  const reduced = useReducedMotion();
  const scale = Math.min(useWindowDimensions().fontScale, 1.2);
  const [width, setWidth] = useState(0);
  const shown = rulerText(value, plusAt);

  const pos = useSharedValue(clamp(value ?? rest, min, max));
  const exact = useSharedValue(shown);
  const empty = useSharedValue(value == null);
  const emitted = useSharedValue<number | null>(value);
  const moving = useSharedValue(false);
  const coasting = useSharedValue(false);
  const caught = useSharedValue(false);
  const home = useSharedValue(clamp(value ?? rest, min, max));
  const dragged = useSharedValue(false);
  const origin = useSharedValue({ x: 0, pos: 0 });
  const samples = useSharedValue<Sample[]>([]);
  const buzzedAt = useSharedValue(0);
  const sentAt = useSharedValue(0);
  const intro = useSharedValue(reduced ? 1 : 0);

  const live = useRef({ value, onChange, onTap, onPillPress });
  live.current = { value, onChange, onTap, onPillPress };
  // values the tape reported that have not come back as a prop yet: those need no tape move
  const pending = useRef<number[]>([]);
  const commit = (v: number) => { if (v !== live.current.value) { live.current.value = v; pending.current.push(v); live.current.onChange(v); } };
  const buzz = () => { Haptics.selectionAsync(); };
  const tapped = () => live.current.onTap?.();
  const pillPressed = () => live.current.onPillPress?.();

  // biome-ignore lint/correctness/useExhaustiveDependencies: mount only; shared values are stable
  useEffect(() => { intro.value = withTiming(1, { duration: 150 }); return () => cancelAnimation(pos); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // A value from outside (-/+, the pad, a prefill) moves the tape quietly and is shown exactly as it is.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the value from outside changes
  useEffect(() => {
    home.value = clamp(value ?? rest, min, max);
    const own = value == null ? -1 : pending.current.indexOf(value);
    if (own >= 0) { pending.current.splice(0, own + 1); return; }
    // -/+, the pad or another set: it wins over a tape that is still coasting
    pending.current = [];
    cancelAnimation(pos);
    moving.value = false;
    coasting.value = false;
    empty.value = value == null;
    exact.value = shown;
    emitted.value = value;
    pos.value = withTiming(home.value, { duration: 150 });
  }, [value, rest]); // eslint-disable-line react-hooks/exhaustive-deps

  const emit = (v: number, now: number) => {
    "worklet";
    if (v !== emitted.value) {
      emitted.value = v;
      empty.value = false;
      if (!coasting.value || now - buzzedAt.value >= BUZZ_MS) { buzzedAt.value = now; scheduleOnRN(buzz); }
    }
  };
  const finish = () => {
    "worklet";
    const v = snapToStep(pos.value, step, min, max);
    emit(v, Date.now());
    exact.value = rulerText(v, plusAt);
    moving.value = false;
    coasting.value = false;
    scheduleOnRN(commit, v);
  };
  useAnimatedReaction(
    () => (moving.value ? snapToStep(pos.value, step, min, max) : null),
    (v) => {
      if (v == null) return;
      if (v === emitted.value) return;
      const now = Date.now();
      emit(v, now);
      // a fast coast passes a step every frame; finish() sends where it came to rest
      if (!coasting.value || now - sentAt.value >= SEND_MS) { sentAt.value = now; scheduleOnRN(commit, v); }
    },
  );

  const pill = useSharedValue(PILL_W);
  const pan = usePanGesture({
    activeOffsetX: [-TAP_PX, TAP_PX],
    failOffsetY: [-24, 24],
    onBegin: (e) => {
      "worklet";
      caught.value = coasting.value;
      dragged.value = false;
      coasting.value = false;
      cancelAnimation(pos);
      origin.value = { x: e.absoluteX, pos: pos.value };
      samples.value = [{ t: Date.now(), x: e.absoluteX }];
    },
    onActivate: () => { "worklet"; dragged.value = true; moving.value = true; },
    onUpdate: (e) => {
      "worklet";
      const now = Date.now();
      samples.value = [...samples.value.slice(-23), { t: now, x: e.absoluteX }];
      pos.value = clamp(origin.value.pos - ((e.absoluteX - origin.value.x) / pps) * step, min, max);
    },
    onFinalize: () => {
      "worklet";
      if (!dragged.value) {
        // a touch on a coasting tape stops it there; a tap during the quiet glide lets it arrive
        if (caught.value) finish();
        else pos.value = withTiming(home.value, { duration: 150 });
        return;
      }
      const to = settleTarget(pos.value, reduced ? 0 : releaseVelocity(samples.value, Date.now()), { step, pps, min, max });
      const ms = reduced ? 0 : coastMs((Math.abs(to - pos.value) / step) * pps);
      if (!ms) { pos.value = to; finish(); return; }
      coasting.value = true;
      pos.value = withTiming(to, { duration: ms, easing: (t: number) => { "worklet"; return coastEase(t, ms); } }, (done) => { "worklet"; if (done) finish(); });
    },
  });
  const tap = useTapGesture({
    maxDuration: TAP_MS,
    maxDistance: TAP_PX,
    onActivate: (e) => {
      "worklet";
      if (caught.value) return;
      scheduleOnRN(e.y <= PILL_H && Math.abs(e.x - width / 2) <= pill.value / 2 + 4 ? pillPressed : tapped);
    },
  });
  const gesture = useSimultaneousGestures(pan, tap);

  const text = useAnimatedProps(() => ({ text: moving.value ? rulerText(snapToStep(pos.value, step, min, max), plusAt) : exact.value }) as object);
  // The pill widens for a long value (102.25) instead of overflowing.
  useAnimatedReaction(
    () => (moving.value ? rulerText(snapToStep(pos.value, step, min, max), plusAt) : exact.value),
    (t) => { pill.value = Math.max(PILL_W, Math.ceil(digitsWidth(t, 26) * scale + 24)); },
    [scale, plusAt, step, min, max],
  );
  const pillStyle = useAnimatedStyle(() => ({ width: pill.value, left: (width - pill.value) / 2 }));
  const textStyle = useAnimatedStyle(() => ({ color: empty.value && !moving.value ? c.text2 : c.text }));
  const enter = useAnimatedStyle(() => ({ opacity: 0.35 + 0.65 * intro.value, transform: [{ translateX: 6 * (1 - intro.value) }] }));
  const ring = useAnimatedStyle(() => {
    const x = width / 2 + (((ghost ?? 0) - pos.value) / step) * pps;
    return { opacity: ghost == null ? 0 : edgeFade(x, width), transform: [{ translateX: x - 4.5 }] };
  });

  const tape = { pos, width, step, pps, labelEvery, min, max };
  const ticks = width ? Math.ceil(width / pps) + 4 : 0;
  const labels = width ? Math.ceil(width / (pps * labelEvery)) + 3 : 0;
  const labelInk = mix(c.subtle, c.text2, 0.8);
  const minorInk = mix(c.subtle, c.chartTick, 0.45);
  return (
    <GestureDetector gesture={gesture}>
      <View testID={testID} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} collapsable={false}
        style={{ flex: 1, height: RULER_HEIGHT, overflow: "hidden" }}
        accessible accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ text: shown }} accessibilityHint={onTap ? "Double tap keeps it and moves to the next value." : undefined}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }, { name: "activate" }]}
        onAccessibilityAction={(e) => {
          const a = e.nativeEvent.actionName;
          if (a === "activate") tapped();
          else live.current.onChange(stepBy(live.current.value ?? rest, a === "increment" ? 1 : -1, step, min, max));
        }}>
        {width ? (
          <Animated.View pointerEvents="none" accessibilityElementsHidden style={[{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }, enter]}>
            <Animated.View style={[{ position: "absolute", top: 0, height: PILL_H, borderRadius: PILL_R, backgroundColor: c.accentSelected }, pillStyle]} />
            <LinearGradient colors={[`${c.subtle}00`, c.subtle, c.subtle, `${c.subtle}00`]} locations={[0, FADE, 1 - FADE, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
              style={{ position: "absolute", left: 0, right: 0, top: PILL_H + GAP, bottom: 0, borderRadius: 4 }} />
            {/* biome-ignore lint/suspicious/noArrayIndexKey: a slot is its place; the slots are recycled */}
            {Array.from({ length: ticks }, (_, i) => <Tick key={i} slot={i} n={ticks} {...tape} label={labelInk} minor={minorInk} accent={c.chartMark} />)}
            {/* biome-ignore lint/suspicious/noArrayIndexKey: a slot is its place; the slots are recycled */}
            {Array.from({ length: labels }, (_, i) => <Label key={i} slot={i} n={labels} {...tape} plusAt={plusAt} pill={pill} color={c.text2} />)}
            <Animated.View style={[{ position: "absolute", left: 0, bottom: 1.5, width: 9, height: 9, borderRadius: 4.5, borderWidth: 2, borderColor: c.chartMark, backgroundColor: c.subtle }, ring]} />
            <Input testID="session-ruler-value" editable={false} maxFontSizeMultiplier={1.2} animatedProps={text} defaultValue={shown}
              style={[{ position: "absolute", left: 0, width, top: 0, height: PILL_H, padding: 0, textAlign: "center", fontSize: 26, fontFamily: fontFamily.bold, fontVariant: ["tabular-nums"] }, textStyle]} />
          </Animated.View>
        ) : null}
      </View>
    </GestureDetector>
  );
}
