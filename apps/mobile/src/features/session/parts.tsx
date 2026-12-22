"use no memo";
import { CaretDown, Check, Gear, List, Microphone, NotePencil, Plus, Trophy, WarningCircle, X } from "phosphor-react-native";
import { memo, useEffect, useRef, useState, type ComponentRef } from "react";
import { Pressable, ScrollView, TextInput, View, useWindowDimensions } from "react-native";
import { fontFamily, radius, useTheme } from "../../theme";
import { Glass, Text, TextScaleCap } from "../../ui";
import { fmtClock } from "./units";
import type { SetGroup } from "./model";

/** Ticks locally; never re-renders the page. */
export function Clock({ startedAt, pausedMs, pausedAt, onPress }: { startedAt: number; pausedMs: number; pausedAt: number | null; onPress: () => void }) {
  const { c } = useTheme();
  const { width } = useWindowDimensions();
  const [, tick] = useState(0);
  useEffect(() => { const i = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(i); }, []);
  const now = Date.now();
  const sec = Math.max(0, (now - startedAt - pausedMs - (pausedAt ? now - pausedAt : 0)) / 1000);
  return (
    <Pressable testID="session-timer" accessibilityRole="button" accessibilityLabel={`Session ${fmtClock(sec)}${pausedAt ? ", paused" : ""}. Workout details`} onPress={onPress}
      style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 10, borderRadius: radius.sm, backgroundColor: c.secondary, flexShrink: 1 }}>
      <Text variant="bodyStrong" tone="secondary" numberOfLines={1} style={{ fontVariant: ["tabular-nums"], flexShrink: 1 }}>{fmtClock(sec)}{pausedAt ? (width < 390 ? " ⏸" : " · paused") : ""}</Text>
    </Pressable>
  );
}

/** Workout bar: minimise, clock, position (opens the exercise list), Finish. */
export function TopBar({ clock, position, onClose, onOverview, onFinish }: { clock: React.ReactNode; position: string; onClose: () => void; onOverview: () => void; onFinish: () => void }) {
  const { c } = useTheme();
  return (
    <TextScaleCap value={1.15}>
    <View style={{ flexDirection: "row", alignItems: "center", minHeight: 44, paddingHorizontal: 16, gap: 8 }}>
      <Glass tone="surface" solid={c.secondary} interactive style={{ width: 44, height: 44, borderRadius: radius.sm, overflow: "hidden" }}>
        <Pressable testID="session-close" accessibilityRole="button" accessibilityLabel="Close workout view, keeps it running" onPress={onClose} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}><CaretDown size={24} color={c.text} /></Pressable>
      </Glass>
      {clock}
      <View style={{ flex: 1 }} />
      <Pressable testID="session-progress" accessibilityRole="button" accessibilityLabel={`Exercise ${position}. All exercises`} onPress={onOverview} style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, borderRadius: radius.sm, backgroundColor: c.secondary }}>
        <Text variant="bodyStrong" style={{ fontVariant: ["tabular-nums"] }}>{position.replace(" of ", "/")}</Text>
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
    <Pressable testID="session-setup-line" accessibilityRole="button" accessibilityLabel={`Setup notes: ${text}`} onPress={onPress} style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, borderRadius: radius.sm, backgroundColor: c.surface }}>
      <Gear size={18} color={c.accentText} />
      <Text variant="label" weight="semibold" numberOfLines={1} style={{ flex: 1, color: c.accentText }}>{text}</Text>
    </Pressable>
  );
}

export type Chip = { key: string; label: string; state: "done" | "now" | "planned" | "warm" | "warm-done"; onPress?: () => void };
/** Evenly divided set row; scrolls and centres the current set once it needs more than 44pt per chip. */
export function SetRow({ chips, onAdd }: { chips: Chip[]; onAdd: () => void }) {
  const { c } = useTheme();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [w, setW] = useState(0);
  const need = chips.length * 52 + 52 > w - 32 + 8;
  const nowIdx = Math.max(0, chips.findIndex((x) => x.state === "now"));
  useEffect(() => { if (need && w) scroll.current?.scrollTo({ x: Math.max(0, nowIdx * 52 - w / 2 + 26), animated: true }); }, [nowIdx, need, w]);
  const body = chips.map((x) => {
    const now = x.state === "now";
    const warm = x.state === "warm" || x.state === "warm-done";
    const done = x.state === "done" || x.state === "warm-done";
    return (
      <Pressable key={x.key} testID={`session-set-chip-${x.key}`} accessibilityRole="button" accessibilityState={{ selected: now }} accessibilityLabel={`${warm ? "Warm-up" : "Set"} ${x.label}${done ? ", logged" : now ? ", current" : ""}`} onPress={x.onPress}
        style={{ flex: need ? undefined : 1, minWidth: need ? 48 : 40, height: 44, borderRadius: radius.md, backgroundColor: now ? c.accent : "transparent", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 2 }}>
        {done ? <Check size={16} color={c.accentText} /> : null}
        <Text variant="bodyStrong" style={{ color: now ? c.onAccent : warm ? c.attn : done ? c.accentText : c.text2, fontVariant: ["tabular-nums"] }}>{warm ? "W" : x.label}</Text>
      </Pressable>
    );
  });
  const plus = (
    <Pressable testID="session-add-set" accessibilityRole="button" accessibilityLabel="Add a set" onPress={onAdd} style={{ width: 44, height: 44, borderRadius: radius.md, backgroundColor: c.hover, alignItems: "center", justifyContent: "center" }}>
      <Plus size={20} color={c.text} />
    </Pressable>
  );
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      {need ? <ScrollView ref={scroll} horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ gap: 4 }}>{body}</ScrollView> : <View style={{ flex: 1, flexDirection: "row", gap: 4 }}>{body}</View>}
      {plus}
    </View>
  );
}

export function SideBar({ left, right, now, first = "left", onLeft, onRight }: { left: string | null; right: string | null; now: "left" | "right"; first?: "left" | "right"; onLeft: () => void; onRight: () => void }) {
  const { c } = useTheme();
  const half = (label: string, sum: string | null, on: boolean, press: () => void) => (
    <Pressable testID={`session-side-${label.toLowerCase()}`} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${label}${sum ? `, ${sum}` : ""}`} onPress={press}
      style={{ flex: 1, minHeight: 44, borderRadius: radius.md, backgroundColor: on ? c.accent : sum ? c.accentSoft : c.subtle, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 6, paddingHorizontal: 8 }}>
      {sum && !on ? <Check size={16} color={c.accentText} /> : null}
      <Text variant="label" weight="semibold" numberOfLines={1} style={{ color: on ? c.onAccent : c.text }}>{sum ? `${label} · ${sum}` : label}</Text>
    </Pressable>
  );
  const L = half("Left", left, now === "left", onLeft), R = half("Right", right, now === "right", onRight);
  return <View style={{ flexDirection: "row", gap: 8 }}>{first === "right" ? <>{R}{L}</> : <>{L}{R}</>}</View>;
}

export function LastTime({ label, text, plan, onUse }: { label: string; text: string; plan?: boolean; onUse: (() => void) | null }) {
  const { c } = useTheme();
  return (
    <View testID="session-last-time" style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8 }}>
      <Text variant="label" maxFontSizeMultiplier={1.2} style={{ color: plan ? c.attn : c.text2 }}>{label}</Text>
      <Text variant="bodyStrong" maxFontSizeMultiplier={1.2} numberOfLines={1} style={{ flex: 1, fontVariant: ["tabular-nums"] }}>{text}</Text>
      {onUse ? <Pressable testID="session-use-last" accessibilityRole="button" accessibilityLabel="Use last time values" onPress={onUse} style={{ minHeight: 44, minWidth: 44, justifyContent: "center", alignItems: "center", paddingHorizontal: 8 }}><Text variant="bodyStrong" maxFontSizeMultiplier={1.2} tone="accent">Use</Text></Pressable> : null}
    </View>
  );
}

export const LoggedRow = memo(function LoggedRow({ n, g, text, rir, pr, selected, onPress, onDelete }: { n: number; g: SetGroup; text: string; rir: string; pr: boolean; selected: boolean; onPress: () => void; onDelete: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable testID={`session-logged-${n}`} accessibilityRole="button" accessibilityLabel={`${text.replace(/×/g, "x")} ${rir}`.trim()} accessibilityHint="Edit this set" onPress={onPress} accessibilityActions={[{ name: "delete", label: "Delete set" }]} onAccessibilityAction={() => onDelete()}
      style={({ pressed }) => ({ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 12, borderRadius: radius.md, paddingHorizontal: 4, backgroundColor: selected ? c.accentSoft : pressed ? c.hover : "transparent" })}>
      <Text variant="bodyStrong" tone={g.warm ? "attn" : "secondary"} style={{ width: 24, fontVariant: ["tabular-nums"] }}>{g.warm ? "W" : n}</Text>
      <Text variant="bodyStrong" numberOfLines={1} style={{ flex: 1, fontVariant: ["tabular-nums"] }}>{text}{pr ? " · PR" : ""}</Text>
      {rir ? <Text variant="label" tone="secondary">{rir}</Text> : null}
    </Pressable>
  );
});

export function RestBar({ startedAt, onSkip }: { startedAt: number; onSkip: () => void }) {
  const { c } = useTheme();
  const [, tick] = useState(0);
  useEffect(() => { const i = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(i); }, []);
  const sec = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
  return (
    <Glass tone="soft" style={{ minHeight: 48, borderRadius: radius.lg, flexDirection: "row", alignItems: "center", overflow: "hidden" }}>
      <View testID="session-rest" accessible accessibilityLabel={`Rest ${fmtClock(sec)}`} accessibilityValue={{ text: String(sec) }} style={{ flex: 1, minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 16 }}>
        <Text variant="caption" weight="semibold" style={{ color: c.accentText, letterSpacing: 0.6 }}>REST</Text>
        <Text variant="heading" weight="semibold" style={{ fontVariant: ["tabular-nums"] }}>{fmtClock(sec)}</Text>
      </View>
      <Pressable testID="session-rest-skip" accessibilityRole="button" accessibilityLabel="Skip rest" onPress={onSkip} style={{ minHeight: 44, minWidth: 64, alignItems: "center", justifyContent: "center", paddingHorizontal: 12 }}><Text variant="bodyStrong" tone="accent">Skip</Text></Pressable>
    </Glass>
  );
}

export function PrBar({ text, onClose }: { text: string; onClose: () => void }) {
  const { c } = useTheme();
  return (
    <View testID="session-pr-banner" accessible accessibilityRole="alert" accessibilityLabel={text} style={{ minHeight: 48, borderRadius: radius.lg, backgroundColor: c.accent, flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 12 }}>
      <Trophy size={22} color={c.onAccent} />
      <Text variant="bodyStrong" style={{ flex: 1, color: c.onAccent }} numberOfLines={2}>{text}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Dismiss" onPress={onClose} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}><X size={18} color={c.onAccent} /></Pressable>
    </View>
  );
}

export function ErrorBar({ text, onRetry }: { text: string; onRetry: () => void }) {
  const { c } = useTheme();
  return (
    <View testID="session-save-error" accessible accessibilityRole="alert" accessibilityLabel={text} style={{ minHeight: 48, borderRadius: radius.lg, backgroundColor: c.dangerSoft, flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 12 }}>
      <WarningCircle size={22} color={c.danger} />
      <Text variant="label" tone="danger" weight="semibold" style={{ flex: 1 }} numberOfLines={3}>{text}</Text>
      <Pressable testID="session-retry" accessibilityRole="button" accessibilityLabel="Retry saving" onPress={onRetry} style={{ minHeight: 44, minWidth: 64, alignItems: "center", justifyContent: "center", paddingHorizontal: 12 }}><Text variant="bodyStrong" tone="danger">Retry</Text></Pressable>
    </View>
  );
}

export function UndoBar({ message, onUndo }: { message: string; onUndo: () => void }) {
  const { c } = useTheme();
  return (
    <Glass tone="action" interactive accessibilityLiveRegion="polite" style={{ minHeight: 48, borderRadius: radius.lg, flexDirection: "row", alignItems: "center", paddingLeft: 16, overflow: "hidden" }}>
      <Text variant="label" style={{ flex: 1, color: c.onAction }} numberOfLines={1}>{message}</Text>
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
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 48, borderBottomWidth: focus ? 2 : 1, borderBottomColor: focus ? c.focus : c.field }}>
      <NotePencil size={22} color={c.text2} />
      <TextInput testID="session-note" accessibilityLabel="Exercise note" value={v} onChangeText={setV} placeholder={placeholder} placeholderTextColor={c.text2} multiline selectionColor={c.accentText}
        onFocus={() => { setFocus(true); onFocus(); }} onBlur={() => { setFocus(false); onBlur(); if (v !== value) onSave(v); }}
        style={{ flex: 1, minHeight: 48, fontSize: 17, fontFamily: fontFamily.regular, color: c.text, paddingVertical: 10 }} />
    </View>
  );
}

export function NextRow({ name, onPress }: { name: string; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable testID="session-next-exercise" accessibilityRole="button" accessibilityLabel={`Next exercise: ${name}`} onPress={onPress} style={{ minHeight: 48, borderRadius: radius.md, backgroundColor: c.accentSoft, flexDirection: "row", alignItems: "center", paddingHorizontal: 16, gap: 8 }}>
      <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>Next: {name}</Text>
      <Text variant="heading" tone="accent">›</Text>
    </Pressable>
  );
}
