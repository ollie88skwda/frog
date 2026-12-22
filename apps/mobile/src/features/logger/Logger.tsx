"use no memo";
import * as Haptics from "expo-haptics";
import { CaretDown, CaretUp, Check, DotsThree, Minus, Notepad, Play, Plus, Stop, Trash, Backspace } from "phosphor-react-native";
import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, { FadeIn, runOnJS } from "react-native-reanimated";
import { radius, useTheme } from "../../theme";
import { Glass, Text } from "../../ui";
import { clock, fieldValueText, num, stepOf, summary } from "./format";
import { Ruler } from "./ruler";
import type { FieldKey, LoggerProps } from "./types";

const LABEL: Record<FieldKey, string> = { weight: "Weight", reps: "Reps", time: "Time", distance: "Distance", rir: "RIR" };
/** Literal ids so the e2e runner (greps src for testIDs) finds the templated ones. */
export const TAB_IDS = { weight: "session-tab-weight", reps: "session-tab-reps", rir: "session-tab-rir", time: "session-tab-time", distance: "session-tab-distance" } as const;
const RIR_CHIPS = [0, 1, 2, 3, 4, 5];

/** Logging-only bottom sheet (peek / open / typing). No sets, notes, rest or menus: those live on the page. */
export function Logger(p: LoggerProps) {
  const { c } = useTheme();
  const { compact: sm, fields, values, selected, state, mode } = p;
  const edit = mode === "edit";
  const dkm = p.distanceUnit ?? "km";
  const sel: FieldKey = fields.includes(selected) ? selected : fields[0]!;
  const cfg = stepOf(sel, p.unit, dkm);
  const sum = summary(values, fields, p.unit, dkm);
  const rirTxt = fields.includes("rir") && values.rir != null ? ` · RIR ${values.rir}` : "";
  const warm = p.kind === "warmup";
  const logWord = edit ? "Save" : warm ? "Log warm-up" : p.side ? `Log ${p.side.toLowerCase()} ·` : "Log";
  const logLabel = `${logWord} ${sum}`.trim();

  // grab-handle drag: up opens, down peeks/closes typing. Separate from the ruler region by construction.
  const toState = (s: "up" | "down") => {
    if (s === "up") p.onState(state === "peek" ? "open" : state);
    else p.onState(state === "typing" ? "open" : "peek");
  };
  const handle = usePanGesture({
    activeOffsetY: [-8, 8],
    onDeactivate: (e) => { "worklet"; if (e.translationY < -24) runOnJS(toState)("up"); else if (e.translationY > 24) runOnJS(toState)("down"); },
  });

  if (state === "peek") {
    return (
      <Animated.View entering={FadeIn.duration(120)} style={{ shadowColor: "#3b2921", shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: -2 }, elevation: 8 }}>
      <Glass tone="surface" style={{ borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingTop: 8, paddingHorizontal: 16, paddingBottom: Math.max(p.bottomInset, 12), gap: 8 }}>
        <GestureDetector gesture={handle}>
          <Pressable accessibilityRole="button" accessibilityLabel="Open logger" onPress={() => p.onState("open")} style={{ height: 20, alignItems: "center", justifyContent: "center" }}>
            <View style={{ width: 36, height: 5, borderRadius: 3, backgroundColor: c.field, opacity: 0.5 }} />
          </Pressable>
        </GestureDetector>
        <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
          <Pressable testID="session-logger-peek" accessibilityRole="button" accessibilityLabel={`${sum}${rirTxt}. Open logger`} onPress={() => p.onState("open")}
            style={{ flex: 1, minHeight: 52, borderRadius: radius.lg, backgroundColor: c.subtle, flexDirection: "row", alignItems: "center", paddingHorizontal: 16, gap: 8 }}>
            <Text variant="heading" weight="semibold" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={{ flexShrink: 1, fontVariant: ["tabular-nums"] }}>{sum}</Text>
            {rirTxt ? <Text variant="label" tone="secondary" numberOfLines={1} style={{ flexShrink: 0 }}>{rirTxt.replace(" · ", "")}</Text> : null}
            <View style={{ flex: 1 }} />
            {rirTxt ? null : <CaretUp size={22} color={c.text2} />}
          </Pressable>
          <LogButton testID="session-log" label={edit ? "Save" : "Log"} full={logLabel} onPress={p.onLog} width={120} height={52} />
        </View>
        {p.error ? <Text variant="caption" tone="danger">{p.error}</Text> : null}
      </Glass>
      </Animated.View>
    );
  }

  const typing = state === "typing";
  return (
    <Animated.View entering={FadeIn.duration(120)} testID="session-logger" style={{ shadowColor: "#3b2921", shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: -2 }, elevation: 8 }}>
    <Glass tone="surface" style={{ borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingTop: 8, paddingHorizontal: 16, paddingBottom: Math.max(p.bottomInset, 12), gap: 8 }}>
      <GestureDetector gesture={handle}>
        <View collapsable={false}>
          <View style={{ alignItems: "center", height: 8, justifyContent: "center" }}><View style={{ width: 36, height: 5, borderRadius: 3, backgroundColor: c.field, opacity: 0.5 }} /></View>
          <View style={{ flexDirection: "row", alignItems: "center", minHeight: 52, gap: 8, marginHorizontal: -16, paddingLeft: 16, paddingRight: 8, marginTop: 6, backgroundColor: c.accentSoft }}>
            <View style={{ width: 24, height: 24, borderRadius: radius.xs, backgroundColor: warm ? c.attnSoft : c.accent, alignItems: "center", justifyContent: "center" }}>
              <Text variant="caption" weight="bold" style={{ color: warm ? c.attn : c.onAccent, fontVariant: ["tabular-nums"] }}>{warm ? "W" : p.setNumber}</Text>
            </View>
            <Pressable testID="session-now-menu" accessibilityRole="button" accessibilityLabel={`${p.setLabel}. Choose a set`} onPress={p.onNow} style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 4 }}>
              <Text variant="bodyStrong" testID="session-set-label" numberOfLines={1}>{edit ? p.setLabel : warm ? "Warm-up" : "Now"}</Text>
              <CaretDown size={16} color={c.accentText} />
            </Pressable>
            {p.side ? <View style={{ height: 28, paddingHorizontal: 8, borderRadius: radius.xs, backgroundColor: c.accent, justifyContent: "center" }}><Text variant="caption" weight="semibold" style={{ color: c.onAccent }}>{p.side}</Text></View> : null}
            {p.draft ? <View testID="session-draft-indicator" accessibilityLabel="Unlogged draft" style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.accentText }} /> : null}
            <View style={{ flex: 1 }} />
            <Pressable testID="session-set-note" accessibilityRole="button" accessibilityLabel={p.note ? "Edit set note" : "Add set note"} onPress={p.onNote}
              style={{ minHeight: 44, paddingHorizontal: 10, borderRadius: radius.sm, flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: p.note ? c.accentSelected : c.surface }}>
              <Notepad size={18} color={p.note ? c.accentText : c.text2} weight={p.note ? "fill" : "regular"} />
              <Text variant="label" tone={p.note ? "accent" : "secondary"}>Note</Text>
            </Pressable>
            {p.topSet && !warm ? <Text testID="session-top-set" variant="caption" weight="bold" tone="accent" numberOfLines={1} style={{ letterSpacing: 1 }}>TOP SET</Text> : null}
            {edit && p.onMenu ? <IconBtn label="Set menu" testID="session-set-menu-open" onPress={p.onMenu}><DotsThree size={24} color={c.text} /></IconBtn> : null}
            <IconBtn label="Collapse logger" testID="session-logger-close" onPress={() => p.onState(typing ? "open" : "peek")}><CaretDown size={22} color={c.text} /></IconBtn>
          </View>
        </View>
      </GestureDetector>

      <View style={{ flexDirection: "row", gap: 8 }}>
        {fields.map((f) => (
          <Card key={f} f={f} p={p} sm={sm} on={f === sel} typing={typing && f === sel} warm={warm && f === "weight"}
            flex={f === "weight" ? 1.35 : 1} />
        ))}
      </View>
      {p.error ? <Text variant="caption" tone="danger" accessibilityLiveRegion="polite" testID="session-log-error">{p.error}</Text> : null}

      {typing && sel !== "rir" ? (
        <Pad key={sel} field={sel} value={values[sel] ?? null} sm={sm} onChange={(v) => p.onAdjust(sel, v)} onDone={() => p.onState("open")} />
      ) : sel === "rir" ? (
        <RirChips value={values.rir ?? null} sm={sm} onRir={p.onRir} />
      ) : sel === "time" ? (
        <TimeAdjuster value={values.time ?? 0} onChange={(v) => p.onAdjust("time", v)} />
      ) : (
        <Adjuster f={sel} value={values[sel] ?? 0} cfg={cfg} onChange={(v) => p.onAdjust(sel, v)} />
      )}

      <View style={{ flexDirection: "row", gap: 8 }}>
        {edit && p.onDelete ? <DeleteButton onConfirm={p.onDelete} h={sm ? 48 : 52} /> : null}
        <LogButton testID="session-log" label={logLabel} full={logLabel} onPress={p.onLog} flex height={sm ? 48 : 52} />
      </View>
    </Glass>
    </Animated.View>
  );
}

function IconBtn({ children, label, onPress, testID }: { children: React.ReactNode; label: string; onPress: () => void; testID?: string }) {
  return <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={4} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>{children}</Pressable>;
}

function LogButton({ label, full, onPress, flex, width, height, testID }: { label: string; full: string; onPress: () => void; flex?: boolean; width?: number; height: number; testID: string }) {
  const { c } = useTheme();
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={full} onPress={onPress}
      style={({ pressed }) => [{ height, width, flex: flex ? 1 : undefined, borderRadius: radius.sm, backgroundColor: c.accent, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 12, opacity: pressed ? 0.8 : 1 }]}>
      <Check size={22} color={c.onAccent} />
      <Text testID="session-log-label" variant="heading" weight="semibold" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} style={{ color: c.onAccent, fontVariant: ["tabular-nums"], flexShrink: 1 }}>{label}</Text>
    </Pressable>
  );
}

function DeleteButton({ onConfirm, h }: { onConfirm: () => void; h: number }) {
  const { c } = useTheme();
  const [armed, setArmed] = useState(false);
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(false), 3000); return () => clearTimeout(t); }, [armed]);
  return (
    <Pressable testID="session-edit-delete" accessibilityRole="button" accessibilityLabel={armed ? "Confirm delete set" : "Delete set"} onPress={() => (armed ? onConfirm() : setArmed(true))}
      style={{ height: h, minWidth: armed ? 104 : 52, paddingHorizontal: 12, borderRadius: radius.lg, backgroundColor: c.dangerSoft, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 6 }}>
      <Trash size={22} color={c.danger} />
      {armed ? <Text variant="label" weight="semibold" tone="danger">Delete?</Text> : null}
    </Pressable>
  );
}

function Card({ f, p, sm, on, typing, warm, flex }: { f: FieldKey; p: LoggerProps; sm: boolean; on: boolean; typing: boolean; warm: boolean; flex: number }) {
  const { c } = useTheme();
  const v = p.values[f] ?? null;
  const fg = warm ? c.attn : v == null ? c.text2 : c.text;
  const hint = f === "rir" ? (p.rirSource === "last" ? "last time" : p.rirSource === "plan" ? (p.rirPlan ? `plan ${p.rirPlan}` : "plan") : p.rirSource === "history" ? "your usual" : null) : f === "weight" && v == null && p.kind !== "warmup" ? "Bodyweight" : null;
  const cmp = hint ? null : p.compare?.[f] ?? null;
  const line = hint ?? cmp?.text ?? " ";
  const txt = f === "weight" && v == null && !p.fields.includes("reps") ? "–" : fieldValueText(f, v);
  const sub = f === "weight" ? p.unit : f === "distance" ? p.distanceUnit ?? "km" : null;
  const a11yName = f === "rir" ? "RIR" : f === "weight" ? "Weight" : f === "reps" ? "Reps" : f === "time" ? "Time" : "Distance";
  return (
    <Pressable
      testID={TAB_IDS[f]} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${a11yName}${sub ? `, ${sub}` : ""}`} accessibilityValue={{ text: txt }} accessibilityHint={line.trim() || undefined}
      onPress={() => { if (!on) { Haptics.selectionAsync(); p.onSelect(f); if (p.state === "typing" && f === "rir") p.onState("open"); } else if (f !== "rir" && p.state === "open") p.onState("typing"); }}
      onLongPress={() => { Haptics.selectionAsync(); p.onAdjust(f, null); }}
      style={{ flex, alignItems: "center", paddingHorizontal: 2 }}>
      <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "center", gap: 4, maxWidth: "100%" }}>
        <Text weight="bold" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ fontSize: sm ? 34 : 40, lineHeight: sm ? 38 : 46, color: fg, fontVariant: ["tabular-nums"], flexShrink: 1 }}>{txt}{typing ? "▏" : ""}</Text>
        {sub && v != null ? <Text variant="label" tone="secondary" style={{ paddingBottom: sm ? 4 : 6 }}>{sub}</Text> : null}
      </View>
      <Text variant="label" tone={on ? "primary" : "secondary"}>{LABEL[f]}</Text>
      <Text variant="caption" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={1} style={{ color: cmp?.state === "up" ? c.accentText : c.text2 }}>{line}</Text>
      <View style={{ alignSelf: "stretch", marginHorizontal: 8, marginTop: 4, height: 3, borderRadius: 2, backgroundColor: on ? c.accent : "transparent" }} />
    </Pressable>
  );
}

function RirChips({ value, sm, onRir }: { value: number | null; sm: boolean; onRir: (n: number) => void }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: "row", gap: 8 }} accessibilityRole="radiogroup">
      {RIR_CHIPS.map((n) => {
        const on = value === n;
        return (
          <Pressable key={n} testID={`session-rir-${n}`} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={n === 5 ? "RIR 5 or more" : `RIR ${n}`} onPress={() => { Haptics.selectionAsync(); onRir(n); }}
            style={{ flex: 1, height: sm ? 44 : 48, borderRadius: radius.md, alignItems: "center", justifyContent: "center", backgroundColor: on ? c.accent : c.hover }}>
            <Text variant="title" style={{ color: on ? c.onAccent : c.text }}>{n === 5 ? "5+" : n}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** -/+ buttons with hold-to-repeat around the drag ruler. */
function Adjuster({ f, value, cfg, onChange }: { f: FieldKey; value: number; cfg: ReturnType<typeof stepOf>; onChange: (v: number) => void }) {
  const { c } = useTheme();
  const vref = useRef(value); vref.current = value;
  const timers = useRef<{ t?: ReturnType<typeof setTimeout>; i?: ReturnType<typeof setInterval> }>({});
  const stop = () => { clearTimeout(timers.current.t); clearInterval(timers.current.i); };
  useEffect(() => stop, []);
  const bump = (dir: 1 | -1, mult = 1) => { const v = Math.round(Math.min(cfg.max, Math.max(0, vref.current + dir * cfg.button * mult)) * 1000) / 1000; vref.current = v; onChange(v); };
  const hold = (dir: 1 | -1) => { bump(dir); Haptics.selectionAsync(); let n = 0; timers.current.t = setTimeout(() => { timers.current.i = setInterval(() => { n++; bump(dir, n > 12 ? 4 : 1); }, 110); }, 380); };
  // Called, not rendered as <B/>: a component made during render remounts on every change, and losing the button
  // mid-press loses onPressOut, which left hold-to-repeat running up to the maximum.
  const stepButton = ({ dir, label }: { dir: 1 | -1; label: string }) => (
    <Pressable testID={`session-${dir > 0 ? "plus" : "minus"}`} accessibilityRole="button" accessibilityLabel={`${dir > 0 ? "Increase" : "Decrease"} ${f} by ${num(cfg.button)}`} onPressIn={() => hold(dir)} onPressOut={stop}
      style={({ pressed }) => ({ width: 60, height: 48, borderRadius: radius.md, backgroundColor: pressed ? c.active : c.hover, alignItems: "center", justifyContent: "center" })}>
      <Text variant="heading" weight="semibold">{label}</Text>
    </Pressable>
  );
  const fmt = f === "weight" || f === "distance" ? (v: number) => num(v) : undefined;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      {stepButton({ dir: -1, label: `−${num(cfg.button)}` })}
      <Ruler value={value} step={cfg.step} min={0} max={cfg.max} labelEvery={cfg.labelEvery} onChange={onChange} format={fmt} />
      {stepButton({ dir: 1, label: `+${num(cfg.button)}` })}
    </View>
  );
}

/** Timed exercises: stopwatch fills Time; -5s/+5s trim. */
function TimeAdjuster({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const { c } = useTheme();
  const [run, setRun] = useState<number | null>(null);
  const [, tick] = useState(0);
  useEffect(() => { if (run == null) return; const i = setInterval(() => tick((n) => n + 1), 250); return () => clearInterval(i); }, [run]);
  const elapsed = run == null ? 0 : Math.floor((Date.now() - run) / 1000);
  const trim = (d: number) => onChange(Math.max(0, value + d));
  const trimButton = ({ d }: { d: number }) => (
    <Pressable testID={`session-time-${d > 0 ? "plus" : "minus"}`} accessibilityRole="button" accessibilityLabel={`${d > 0 ? "Add" : "Remove"} 5 seconds`} onPress={() => trim(d)}
      style={{ width: 72, height: 48, borderRadius: radius.md, backgroundColor: c.hover, alignItems: "center", justifyContent: "center" }}><Text variant="bodyStrong">{d > 0 ? "+5s" : "−5s"}</Text></Pressable>
  );
  return (
    <View style={{ flexDirection: "row", gap: 8 }}>
      {trimButton({ d: -5 })}
      <Pressable testID="session-stopwatch" accessibilityRole="button" accessibilityLabel={run == null ? "Start stopwatch" : "Stop stopwatch"}
        onPress={() => { if (run == null) { setRun(Date.now()); } else { onChange(Math.max(1, Math.round((Date.now() - run) / 1000))); setRun(null); } Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); }}
        style={{ flex: 1, height: 48, borderRadius: radius.md, backgroundColor: c.accent, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 8 }}>
        {run == null ? <Play size={20} color={c.onAccent} /> : <Stop size={20} color={c.onAccent} />}
        <Text variant="bodyStrong" style={{ color: c.onAccent, fontVariant: ["tabular-nums"] }}>{run == null ? "Start stopwatch" : `${clock(elapsed)} Stop`}</Text>
      </Pressable>
      {trimButton({ d: 5 })}
    </View>
  );
}

/** Number pad, second tap only. Digits replace on first key; time shifts digits in from the right (m:ss). Done returns to the ruler. */
function Pad({ field, value, sm, onChange, onDone }: { field: FieldKey; value: number | null; sm: boolean; onChange: (v: number | null) => void; onDone: () => void }) {
  const { c } = useTheme();
  const buf = useRef<string | null>(null); // null = untouched (first key replaces)
  const h = sm ? 44 : 52;
  const decimal = field === "weight" || field === "distance";
  const key = (k: string) => {
    Haptics.selectionAsync();
    let s = buf.current;
    if (k === "back") s = s == null ? "" : s.slice(0, -1);
    else if (k === ".") { if (!decimal) return; s = s == null ? "0." : s.includes(".") ? s : s + "."; }
    else s = (s == null || s === "0" ? "" : s) + k;
    if (s.length > 7) return;
    buf.current = s;
    if (field === "time") { const d = s.replace(/\D/g, "").padStart(1, "0"); const n = Number(d); onChange(Math.floor(n / 100) * 60 + (n % 100)); }
    else onChange(s === "" || s === "." ? null : Number(s));
  };
  const padKey = (k: string, label?: React.ReactNode) => (
    <Pressable key={k} testID={`pad-key-${k === "back" ? "back" : k === "." ? "dot" : k}`} accessibilityRole="button" accessibilityLabel={k === "back" ? "Delete" : k === "." ? "Decimal point" : k} onPress={() => key(k)}
      style={({ pressed }) => ({ flex: 1, height: h, borderRadius: radius.md, backgroundColor: pressed ? c.active : c.hover, alignItems: "center", justifyContent: "center" })}>
      {label ?? <Text variant="title" weight="semibold" style={{ fontVariant: ["tabular-nums"] }}>{k}</Text>}
    </Pressable>
  );
  return (
    <View testID="session-pad" style={{ flexDirection: "row", gap: 8 }}>
      <View style={{ flex: 4, gap: 8 }}>
        <View style={{ flexDirection: "row", gap: 8 }}>{["1", "2", "3"].map((k) => padKey(k))}{padKey("back", <Backspace size={24} color={c.text} />)}</View>
        <View style={{ flexDirection: "row", gap: 8 }}>{["4", "5", "6"].map((k) => padKey(k))}{decimal ? padKey(".") : <View style={{ flex: 1 }} />}</View>
        <View style={{ flexDirection: "row", gap: 8 }}>{["7", "8", "9", "0"].map((k) => padKey(k))}</View>
      </View>
      <Pressable testID="pad-key-done" accessibilityRole="button" accessibilityLabel="Done" onPress={onDone}
        style={{ flex: 1, borderRadius: radius.md, backgroundColor: c.accent, alignItems: "center", justifyContent: "center" }}>
        <Text variant="bodyStrong" style={{ color: c.onAccent }}>Done</Text>
      </Pressable>
    </View>
  );
}
