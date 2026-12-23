"use no memo";
import { CaretDown, CaretRight, Check, Gear, List, Microphone, NotePencil, PencilSimple, Plus, Trophy, WarningCircle } from "phosphor-react-native";
import { memo, useEffect, useRef, useState, type ComponentRef } from "react";
import { Pressable, ScrollView, TextInput, View, useWindowDimensions } from "react-native";
import { edge, fontFamily, gutter, radius, useTheme } from "../../theme";
import { Glass, ListName, Text, TextScaleCap } from "../../ui";
import { dayLabel } from "./Started";
import { fmtClock, workoutClock } from "./units";
import type { SetGroup } from "./model";

/** Ticks locally; never re-renders the page. A workout logged for an earlier day shows its date instead. Never cut short. */
export function Clock({ startedAt, past, pausedMs, pausedAt, onPress }: { startedAt: number; past: boolean; pausedMs: number; pausedAt: number | null; onPress: () => void }) {
  const { c } = useTheme();
  const [, tick] = useState(0);
  useEffect(() => { const i = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(i); }, []);
  const now = Date.now();
  const sec = Math.max(0, (now - startedAt - pausedMs - (pausedAt ? now - pausedAt : 0)) / 1000);
  const text = past ? dayLabel(startedAt) : `${workoutClock(sec)}${pausedAt ? " ⏸" : ""}`;
  return (
    <Pressable testID="session-timer" accessibilityRole="button" accessibilityLabel={`${past ? `Workout on ${text}` : `Workout time ${fmtClock(sec)}${pausedAt ? ", paused" : ""}`}. Workout details`} onPress={onPress}
      style={{ minHeight: 44, flexDirection: "row", alignItems: "center", paddingHorizontal: 8, borderRadius: radius.sm, backgroundColor: c.secondary, flexShrink: 1 }}>
      <Text variant="bodyStrong" tone="secondary" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ fontVariant: ["tabular-nums"] }}>{text}</Text>
    </Pressable>
  );
}

/** Workout bar: minimise, clock, position (opens the exercise list), Finish. */
export function TopBar({ clock, position, onClose, onOverview, onFinish }: { clock: React.ReactNode; /** "2 of 5"; null with no exercises yet */ position: string | null; onClose: () => void; onOverview: () => void; onFinish: () => void }) {
  const { c } = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const tight = width < 400 && fontScale > 1.1; // small phone, large text: "2/5", and the clock gives way first
  return (
    <TextScaleCap value={1.15}>
    <View style={{ flexDirection: "row", alignItems: "center", minHeight: 44, paddingHorizontal: gutter, gap: 8 }}>
      <View style={{ width: 44, height: 44, borderRadius: radius.sm, backgroundColor: c.secondary }}>
        <Pressable testID="session-close" accessibilityRole="button" accessibilityLabel="Close workout view, keeps it running" onPress={onClose} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}><CaretDown size={24} color={c.text} /></Pressable>
      </View>
      {clock}
      <View style={{ flex: 1 }} />
      <Pressable testID="session-progress" accessibilityRole="button" accessibilityLabel={position ? `Exercise ${position}. All exercises` : "All exercises"} onPress={onOverview} style={{ minHeight: 44, minWidth: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 8, flexShrink: 0, borderRadius: radius.sm, backgroundColor: c.secondary }}>
        {position ? <Text variant="bodyStrong" numberOfLines={1} style={{ fontVariant: ["tabular-nums"] }}>{tight ? position.replace(" of ", "/") : position}</Text> : null}
        <List size={22} color={c.text} />
      </Pressable>
      <Pressable testID="session-finish" accessibilityRole="button" accessibilityLabel="Finish workout" onPress={onFinish} style={({ pressed }) => ({ minHeight: 44, justifyContent: "center", paddingHorizontal: 12, borderRadius: radius.sm, backgroundColor: pressed ? c.accentSelected : c.accentSoft })}>
        <Text variant="bodyStrong" tone="accent">Finish</Text>
      </Pressable>
    </View>
    </TextScaleCap>
  );
}

export function MicButton({ listening, onPress }: { listening: boolean; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable testID="session-mic" accessibilityRole="button" accessibilityLabel={listening ? "Stop listening" : "Log a set by voice"} onPress={onPress} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: radius.sm, backgroundColor: listening ? c.accent : c.secondary }}>
      <Microphone size={24} color={listening ? c.onAccent : c.text} weight={listening ? "fill" : "regular"} />
    </Pressable>
  );
}

export function SetupLine({ text, onPress }: { text: string; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable testID="session-setup-line" accessibilityRole="button" accessibilityLabel={`Setup notes: ${text}`} onPress={onPress} style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.sm, borderWidth: edge, borderColor: c.border, backgroundColor: c.surface }}>
      <Gear size={20} color={c.accentText} />
      <Text variant="label" numberOfLines={3} style={{ flex: 1 }}>{text}</Text>
    </Pressable>
  );
}

export type Chip = { key: string; label: string; state: "done" | "now" | "planned" | "warm" | "warm-done"; onPress?: () => void };
/** One tab per set; the current one says "Set 2". Scrolls to it once the row is full. Only logged and current sets can be pressed, so only those have a fill. */
export function SetRow({ chips, onAdd }: { chips: Chip[]; onAdd: () => void }) {
  const { c } = useTheme();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [w, setW] = useState(0);
  const need = chips.length * 56 + 32 > w - 52;
  const nowIdx = Math.max(0, chips.findIndex((x) => x.state === "now"));
  useEffect(() => { if (need && w) scroll.current?.scrollTo({ x: Math.max(0, nowIdx * 56 - w / 2 + 44), animated: true }); }, [nowIdx, need, w]);
  const body = chips.map((x) => {
    const now = x.state === "now";
    const warm = x.label === "W";
    const done = x.state === "done" || x.state === "warm-done";
    return (
      <Pressable key={x.key} testID={now ? "session-set-no" : `session-set-chip-${x.key}`} accessibilityRole="button" accessibilityState={{ selected: now, disabled: !x.onPress }} disabled={!x.onPress} accessibilityLabel={`${warm ? "Warm-up" : `Set ${x.label}`}${done ? ", logged. Fix it" : now ? ", current" : ", not done yet"}`} onPress={x.onPress}
        style={{ flex: need ? undefined : now ? 2 : 1, minWidth: now ? 80 : 48, height: 44, paddingHorizontal: 8, borderRadius: radius.md, borderWidth: edge, borderColor: now ? c.accent : c.border, backgroundColor: now ? c.accent : done ? c.accentSoft : "transparent", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4 }}>
        {done ? <Check size={16} color={c.accentText} weight="bold" /> : null}
        <Text variant="bodyStrong" numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ color: now ? c.onAccent : warm ? c.attn : done ? c.accentText : c.text2, fontVariant: ["tabular-nums"] }}>{now ? (warm ? "Warm-up" : `Set ${x.label}`) : x.label}</Text>
      </Pressable>
    );
  });
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      {need ? <ScrollView ref={scroll} horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ gap: 8 }}>{body}</ScrollView> : <View style={{ flex: 1, flexDirection: "row", gap: 8 }}>{body}</View>}
      <Pressable testID="session-add-set" accessibilityRole="button" accessibilityLabel="Add a set" onPress={onAdd} style={({ pressed }) => ({ width: 44, height: 44, borderRadius: radius.md, backgroundColor: pressed ? c.active : c.secondary, alignItems: "center", justifyContent: "center" })}>
        <Plus size={20} color={c.text} />
      </Pressable>
    </View>
  );
}

export function SideBar({ left, right, now, first = "left", onLeft, onRight }: { left: string | null; right: string | null; now: "left" | "right"; first?: "left" | "right"; onLeft: () => void; onRight: () => void }) {
  const { c } = useTheme();
  const half = (label: string, sum: string | null, on: boolean, press: () => void) => (
    <Pressable testID={`session-side-${label.toLowerCase()}`} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${label}${sum ? `, ${sum}` : ""}`} onPress={press}
      style={{ flex: 1, minHeight: 44, borderRadius: radius.md, backgroundColor: on ? c.accent : sum ? c.accentSoft : c.subtle, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 8, paddingHorizontal: 8, borderWidth: edge, borderColor: on ? c.accent : c.border }}>
      {sum && !on ? <Check size={16} color={c.accentText} /> : null}
      <Text variant="label" style={{ color: on ? c.onAccent : c.text, flexShrink: 1, textAlign: "center" }}>{sum ? whole(`${label} · ${sum}`) : label}</Text>
    </Pressable>
  );
  const L = half("Left", left, now === "left", onLeft), R = half("Right", right, now === "right", onRight);
  return <View style={{ flexDirection: "row", gap: 8 }}>{first === "right" ? <>{R}{L}</> : <>{L}{R}</>}</View>;
}

export function LastTime({ label, text, plan, onUse }: { label: string; text: string; plan?: boolean; onUse: (() => void) | null }) {
  const { c } = useTheme();
  return (
    <View testID="session-last-time" style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 12 }}>
      <View style={{ flex: 1 }}>
        <Text variant="caption" style={{ color: plan ? c.attn : c.text2 }}>{label}</Text>
        <Text variant="bodyStrong" style={{ fontVariant: ["tabular-nums"] }}>{whole(text)}</Text>
      </View>
      {onUse ? <Pressable testID="session-use-last" accessibilityRole="button" accessibilityLabel="Fill in what you did last time" onPress={onUse} style={({ pressed }) => ({ minHeight: 44, justifyContent: "center", paddingHorizontal: 16, borderRadius: radius.sm, backgroundColor: pressed ? c.active : c.secondary })}><Text variant="label" maxFontSizeMultiplier={1.3}>Fill in</Text></Pressable> : null}
    </View>
  );
}

/** Values stay whole: "100 kg × 5" never splits, the line breaks at " · " instead. */
const whole = (s: string) => s.split(" · ").map((x) => x.replace(/ /g, "\u00a0")).join(" · ");

export const LoggedRow = memo(function LoggedRow({ n, g, text, rir, beat, selected, onPress, onDelete }: { n: number; g: SetGroup; text: string; rir: string; beat: string | null; selected: boolean; onPress: () => void; onDelete: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable testID={`session-logged-${n}`} accessibilityRole="button" accessibilityLabel={`${text.replace(/×/g, "x")} ${rir}${beat ? `. ${beat}` : ""}`.trim()} accessibilityHint="Fix this set" onPress={onPress} accessibilityActions={[{ name: "delete", label: "Delete set" }]} onAccessibilityAction={() => onDelete()}
      style={({ pressed }) => ({ minHeight: 52, flexDirection: "row", alignItems: "center", gap: 12, borderRadius: radius.lg, borderWidth: edge, borderColor: selected ? c.accentText : c.border, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: selected ? c.accentSoft : pressed ? c.hover : c.surface })}>
      <Text variant="bodyStrong" tone={g.warm ? "attn" : "secondary"} style={{ minWidth: 16, fontVariant: ["tabular-nums"] }}>{g.warm ? "W" : n}</Text>
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong" style={{ fontVariant: ["tabular-nums"] }}>{whole(text)}</Text>
        {rir ? <Text variant="label" tone="secondary" weight="regular">{rir}</Text> : null}
        {beat ? <Text testID="session-beat-last" variant="label" tone="accent">{beat}</Text> : null}
      </View>
      <PencilSimple size={20} color={c.text2} />
    </Pressable>
  );
});

function BarButton({ label, a11y, onPress, testID, color }: { label: string; a11y: string; onPress: () => void; testID: string; color?: string }) {
  const { c } = useTheme();
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={a11y} onPress={onPress} style={({ pressed }) => ({ minHeight: 44, minWidth: 64, alignItems: "center", justifyContent: "center", paddingHorizontal: 12, borderRadius: radius.sm, backgroundColor: pressed ? c.active : c.surface })}>
      <Text variant="label" maxFontSizeMultiplier={1.3} style={{ color: color ?? c.text }}>{label}</Text>
    </Pressable>
  );
}

/** Rest stopwatch. Undo for the set just logged sits here, so one bar shows instead of two. */
export function RestBar({ startedAt, onSkip, onUndo }: { startedAt: number; onSkip: () => void; onUndo: (() => void) | null }) {
  const { c } = useTheme();
  const [, tick] = useState(0);
  useEffect(() => { const i = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(i); }, []);
  const sec = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
  return (
    <Glass tone="soft" style={{ minHeight: 52, borderRadius: radius.lg, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 4, overflow: "hidden" }}>
      <View testID="session-rest" accessible accessibilityLabel={`Resting ${fmtClock(sec)}`} accessibilityValue={{ text: String(sec) }} style={{ flex: 1, minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 12 }}>
        <Text variant="label" maxFontSizeMultiplier={1.3} numberOfLines={1} style={{ color: c.accentText, flexShrink: 1 }}>Resting</Text>
        <Text variant="heading" maxFontSizeMultiplier={1.3} style={{ fontVariant: ["tabular-nums"], flexShrink: 0 }}>{fmtClock(sec)}</Text>
      </View>
      {onUndo ? <BarButton testID="session-undo" label="Undo" a11y="Undo the set you just logged" onPress={onUndo} /> : null}
      <BarButton testID="session-rest-skip" label="Skip" a11y="Skip rest" onPress={onSkip} />
    </Glass>
  );
}

/** Record ribbon: one short line, gone after 5 s or at the next touch, so the current set stays on screen. */
/** Closes itself after 5 s. Give it a `key`, so a new record gets its own 5 s. */
export function PrBar({ detail, onClose }: { detail: string; onClose: () => void }) {
  const { c } = useTheme();
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; }, [onClose]);
  useEffect(() => { const t = setTimeout(() => close.current(), 5000); return () => clearTimeout(t); }, []);
  const text = detail ? `New record: ${detail.split("\n").map((x) => x.charAt(0).toLowerCase() + x.slice(1)).join(", ")}` : "New record";
  return (
    <Pressable testID="session-pr-banner" accessibilityRole="alert" accessibilityLabel={text} accessibilityHint="Dismiss" onPress={onClose}
      style={{ minHeight: 44, borderRadius: radius.lg, backgroundColor: c.accentSoft, borderWidth: edge, borderColor: c.accentText, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12, paddingVertical: 8 }}>
      <Trophy size={20} color={c.accentText} weight="fill" />
      <Text variant="label" style={{ flex: 1 }}>{text}</Text>
    </Pressable>
  );
}

export function ErrorBar({ text, onRetry }: { text: string; onRetry: () => void }) {
  const { c } = useTheme();
  return (
    <View testID="session-save-error" accessible accessibilityRole="alert" accessibilityLabel={text} style={{ minHeight: 48, borderRadius: radius.lg, backgroundColor: c.dangerSoft, flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 12 }}>
      <WarningCircle size={22} color={c.danger} />
      <Text variant="label" tone="danger" weight="semibold" style={{ flex: 1, paddingVertical: 8 }}>{text}</Text>
      <Pressable testID="session-retry" accessibilityRole="button" accessibilityLabel="Retry saving" onPress={onRetry} style={{ minHeight: 44, minWidth: 64, alignItems: "center", justifyContent: "center", paddingHorizontal: 12 }}><Text variant="bodyStrong" tone="danger">Retry</Text></Pressable>
    </View>
  );
}

export function UndoBar({ message, onUndo }: { message: string; onUndo: () => void }) {
  const { c } = useTheme();
  return (
    <Glass tone="action" interactive accessibilityLiveRegion="polite" style={{ minHeight: 48, borderRadius: radius.lg, flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 16, overflow: "hidden" }}>
      <Text variant="label" style={{ flex: 1, color: c.onAction, paddingVertical: 8 }}>{message}</Text>
      <Pressable testID="session-undo" accessibilityRole="button" accessibilityLabel="Undo" onPress={onUndo} style={{ minHeight: 44, minWidth: 64, alignItems: "center", justifyContent: "center", paddingHorizontal: 12 }}><Text variant="label" weight="bold" style={{ color: c.onAction }}>Undo</Text></Pressable>
    </Glass>
  );
}

export function NoteField({ value, placeholder, onSave, onFocus, onBlur }: { value: string; placeholder: string; onSave: (v: string) => void; onFocus: () => void; onBlur: () => void }) {
  const { c } = useTheme();
  const [v, setV] = useState(value);
  const [focus, setFocus] = useState(false);
  useEffect(() => { if (!focus) setV(value); }, [value, focus]);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 48, paddingHorizontal: 12, borderRadius: radius.lg, borderWidth: focus ? 2 : edge, borderColor: focus ? c.focus : c.field, backgroundColor: c.surface }}>
      <NotePencil size={22} color={c.text2} />
      <TextInput testID="session-note" accessibilityLabel="Exercise note" value={v} onChangeText={setV} placeholder={placeholder} placeholderTextColor={c.text2} multiline selectionColor={c.accentText}
        onFocus={() => { setFocus(true); onFocus(); }} onBlur={() => { setFocus(false); onBlur(); if (v !== value) onSave(v); }}
        style={{ flex: 1, minHeight: 48, fontSize: 17, fontFamily: fontFamily.regular, color: c.text, paddingVertical: 12 }} />
    </View>
  );
}

export function NextRow({ name, onPress }: { name: string; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable testID="session-next-exercise" accessibilityRole="button" accessibilityLabel={`Next exercise: ${name}`} onPress={onPress} style={({ pressed }) => ({ minHeight: 60, borderRadius: radius.lg, backgroundColor: c.accent, opacity: pressed ? 0.85 : 1, flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 8, gap: 12 })}>
      <View style={{ flex: 1 }}>
        <Text variant="label" style={{ color: c.onAccent }}>Next exercise</Text>
        <ListName style={{ color: c.onAccent }}>{name}</ListName>
      </View>
      <CaretRight size={22} color={c.onAccent} />
    </Pressable>
  );
}
