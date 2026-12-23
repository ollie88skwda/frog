"use no memo";
import * as Haptics from "expo-haptics";
import { CaretDown, Check, DotsThree, Minus, Notepad, PencilSimple, Play, Plus, Stop, Trash, Backspace, X } from "phosphor-react-native";
import { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, { FadeIn, runOnJS } from "react-native-reanimated";
import { edge, gutter, radius, useTheme } from "../../theme";
import { Glass, Text } from "../../ui";
import { stepBy } from "./drum";
import { clock, fieldValueText, num, stepOf, summary } from "./format";
import { Ruler } from "./ruler";
import type { FieldKey, LoggerProps, LoggerUnits, LoggerValues } from "./types";

const LABEL: Record<FieldKey, string> = { weight: "Weight", reps: "Reps", time: "Time", distance: "Distance", rir: "RIR" };
/** Literal ids so the e2e runner (greps src for testIDs) finds the templated ones. */
export const TAB_IDS = { weight: "session-tab-weight", reps: "session-tab-reps", rir: "session-tab-rir", time: "session-tab-time", distance: "session-tab-distance" } as const;

/** Logging-only bottom sheet (peek / open / typing). No sets, notes, rest or menus: those live on the page. */
export function Logger(p: LoggerProps) {
  const { c } = useTheme();
  const { compact: sm, fields, values, selected, state, mode } = p;
  const edit = mode === "edit";
  const dkm = p.distanceUnit ?? "km";
  const sel: FieldKey = fields.includes(selected) ? selected : fields[0]!;
  const sum = summary(values, fields, p.unit, dkm);
  const rirTxt = fields.includes("rir") && values.rir != null ? ` · ${values.rir}${values.rir >= 5 ? "+" : ""} RIR` : "";
  const warm = p.kind === "warmup";
  // Names what is about to be saved. With a side the values above are enough, so nothing has to be squeezed.
  const logLabel = edit ? "Save changes" : warm ? "Log warm-up" : p.side ? `Log ${p.side.toLowerCase()} side${rirTxt}` : `Log ${sum}${rirTxt}`;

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
      <Glass tone="surface" style={{ borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingTop: 8, paddingHorizontal: gutter, paddingBottom: Math.max(p.bottomInset, 12), gap: 12 }}>
        <GestureDetector gesture={handle}>
          <Pressable accessibilityRole="button" accessibilityLabel="Open logger" onPress={() => p.onState("open")} style={{ height: 20, alignItems: "center", justifyContent: "center" }}>
            <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: c.field, opacity: 0.5 }} />
          </Pressable>
        </GestureDetector>
        <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
          <Pressable testID="session-logger-peek" accessibilityRole="button" accessibilityLabel={`${sum}${rirTxt}. Change`} onPress={() => p.onState("open")}
            style={{ flex: 1, minHeight: 56, borderRadius: radius.lg, borderWidth: edge, borderColor: c.border, backgroundColor: c.secondary, flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 4, gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Text variant="heading" weight="semibold" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={{ fontVariant: ["tabular-nums"] }}>{sum}</Text>
              {rirTxt ? <Text variant="caption" tone="secondary" numberOfLines={1}>{rirTxt.replace(" · ", "")}</Text> : null}
            </View>
            <View style={{ alignItems: "center" }}>
              <PencilSimple size={18} color={c.text} />
              <Text variant="caption" weight="semibold">Change</Text>
            </View>
          </Pressable>
          <LogButton testID="session-log" label={edit ? "Save" : p.extra ? "Extra set" : "Log"} full={logLabel} onPress={p.onLog} quiet={p.extra} width={p.extra ? 136 : 112} height={56} />
        </View>
        {p.error ? <Text variant="caption" tone="danger">{p.error}</Text> : null}
      </Glass>
      </Animated.View>
    );
  }

  const typing = state === "typing";
  return (
    <Animated.View entering={FadeIn.duration(120)} testID="session-logger" style={{ shadowColor: "#3b2921", shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: -2 }, elevation: 8 }}>
    <Glass tone="surface" style={{ borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingTop: 8, paddingHorizontal: gutter, paddingBottom: Math.max(p.bottomInset, 12), gap: 12 }}>
      <GestureDetector gesture={handle}>
        <View collapsable={false}>
          <View style={{ alignItems: "center", height: 8, justifyContent: "center" }}><View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: c.field, opacity: 0.5 }} /></View>
          <View style={{ flexDirection: "row", alignItems: "center", minHeight: 44, gap: 8, marginTop: 8 }}>
            {edit || warm || p.side ? <Text testID="session-set-label" variant="heading" numberOfLines={1} style={{ flexShrink: 1, color: warm ? c.attn : c.text }}>{edit || warm ? p.setLabel : `${p.side} side`}</Text> : null}
            {edit && p.onMenu ? null : (
              <Pressable testID="session-set-note" accessibilityRole="button" accessibilityLabel={p.note ? "Edit the note for this set" : "Add a note for this set"} onPress={p.onNote}
                style={{ minHeight: 44, paddingHorizontal: 12, borderRadius: radius.sm, flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: p.note ? c.accentSelected : c.secondary }}>
                <Notepad size={20} color={p.note ? c.accentText : c.text} weight={p.note ? "fill" : "regular"} />
                <Text variant="label" tone={p.note ? "accent" : "primary"}>{p.note ? "Set note" : "Add set note"}</Text>
              </Pressable>
            )}
            {p.draft ? <View testID="session-draft-indicator" accessible accessibilityLabel="Not logged yet" style={{ width: 8, height: 8, borderRadius: radius.xs, backgroundColor: c.accentText }} /> : null}
            <View style={{ flex: 1 }} />
            {edit && p.onMenu ? (
              <Pressable testID="session-set-menu-open" accessibilityRole="button" accessibilityLabel="More options for this set" onPress={p.onMenu} style={{ minHeight: 44, paddingHorizontal: 12, borderRadius: radius.sm, flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: c.secondary }}>
                <DotsThree size={24} color={c.text} weight="bold" /><Text variant="label">Options</Text>
              </Pressable>
            ) : null}
            <IconBtn label={typing ? "Close number pad" : edit ? "Cancel, keep the set as it was" : "Make this smaller"} testID="session-logger-close" onPress={() => p.onState(typing ? "open" : "peek")}>{edit && !typing ? <X size={22} color={c.text} /> : <CaretDown size={22} color={c.text} />}</IconBtn>
          </View>
        </View>
      </GestureDetector>

      <SetValues resetKey={`${p.exercise}:${p.setLabel}:${p.side}`} fields={fields} values={values} ghost={p.ghost} unit={p.unit} distanceUnit={dkm} selected={sel} typing={typing} warm={warm} compact={sm}
        onSelect={p.onSelect} onTyping={(on) => p.onState(on ? "typing" : "open")} onAdjust={p.onAdjust}>
        {p.error ? <Text variant="caption" tone="danger" accessibilityLiveRegion="polite" testID="session-log-error">{p.error}</Text> : null}
      </SetValues>

      <View style={{ flexDirection: "row", gap: 8 }}>
        {edit && p.onDelete ? <DeleteButton onConfirm={p.onDelete} h={sm ? 48 : 52} /> : null}
        <LogButton testID="session-log" label={logLabel} full={logLabel} onPress={p.onLog} quiet={p.extra} flex height={sm ? 48 : 52} />
      </View>
    </Glass>
    </Animated.View>
  );
}

function IconBtn({ children, label, onPress, testID }: { children: React.ReactNode; label: string; onPress: () => void; testID?: string }) {
  const { c } = useTheme();
  return <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={{ width: 44, height: 44, borderRadius: radius.sm, backgroundColor: c.secondary, alignItems: "center", justifyContent: "center" }}>{children}</Pressable>;
}

function LogButton({ label, full, onPress, flex, width, height, testID, quiet }: { quiet?: boolean; label: string; full: string; onPress: () => void; flex?: boolean; width?: number; height: number; testID: string }) {
  const { c } = useTheme();
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={full} onPress={onPress}
      style={({ pressed }) => [{ height, width, flex: flex ? 1 : undefined, borderRadius: radius.sm, backgroundColor: quiet ? c.secondary : c.accent, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 12, opacity: pressed ? 0.8 : 1 }]}>
      {quiet ? <Plus size={20} color={c.text} /> : <Check size={22} color={c.onAccent} />}
      <Text testID="session-log-label" variant="heading" weight="semibold" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ color: quiet ? c.text : c.onAccent, fontVariant: ["tabular-nums"], flexShrink: 1 }}>{label}</Text>
    </Pressable>
  );
}

function DeleteButton({ onConfirm, h }: { onConfirm: () => void; h: number }) {
  const { c } = useTheme();
  const [armed, setArmed] = useState(false);
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(false), 3000); return () => clearTimeout(t); }, [armed]);
  return (
    <Pressable testID="session-edit-delete" accessibilityRole="button" accessibilityLabel={armed ? "Confirm delete set" : "Delete set"} onPress={() => (armed ? onConfirm() : setArmed(true))}
      style={{ height: h, minWidth: armed ? 104 : 52, paddingHorizontal: 12, borderRadius: radius.sm, backgroundColor: c.dangerSoft, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 8 }}>
      <Trash size={22} color={c.danger} />
      {armed ? <Text variant="label" weight="semibold" tone="danger">Delete?</Text> : null}
    </Pressable>
  );
}

type ValuesProps = {
  fields: FieldKey[]; values: LoggerValues; unit: LoggerUnits["weight"]; distanceUnit: LoggerUnits["distance"];
  /** a tap or a long press on the number already in hand. */
  selected: FieldKey; typing: boolean; warm?: boolean; compact: boolean;
  onSelect: (f: FieldKey) => void; onTyping: (on: boolean) => void; onAdjust: (f: FieldKey, v: number | null) => void;
};

/** The set's values: big numbers, then the ruler or the number pad for the chosen one. The workout logger and the history set editor share it. */
export function SetValues({ resetKey, ghost, children, ...p }: ValuesProps & { resetKey: string; ghost?: LoggerValues; children?: React.ReactNode }) {
  const { fields, values, typing, compact: sm } = p;
  const sel = fields.includes(p.selected) ? p.selected : fields[0]!;
  const cfg = stepOf(sel, p.unit, p.distanceUnit);
  // a tap on the tape keeps the value and moves to the next one
  const next = fields[fields.indexOf(sel) + 1];
  const advance = () => { Haptics.selectionAsync(); if (next) p.onSelect(next); };
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {fields.map((f) => (
          <Card key={f} f={f} p={p} on={f === sel} flex={f === "weight" ? 1.35 : 1} />
        ))}
      </View>
      {children}
      {typing ? (
        <Pad key={sel} field={sel} value={values[sel] ?? null} sm={sm} onChange={(v) => p.onAdjust(sel, v)} onDone={() => p.onTyping(false)} />
      ) : sel === "time" ? (
        <TimeAdjuster value={values.time ?? 0} onChange={(v) => p.onAdjust("time", v)} />
      ) : (
        <Adjuster key={`${resetKey}:${sel}`} f={sel} value={values[sel] ?? null} ghost={ghost?.[sel] ?? null} cfg={cfg} onTap={advance} onType={() => p.onTyping(true)} onChange={(v) => p.onAdjust(sel, v)} />
      )}
    </View>
  );
}

function Card({ f, p, on, flex }: { f: FieldKey; p: ValuesProps; on: boolean; flex: number }) {
  const { c } = useTheme();
  const sm = p.compact;
  const typing = on && p.typing;
  const warm = p.warm && f === "weight";
  const v = p.values[f] ?? null;
  const fg = warm ? c.attn : v == null ? c.text2 : c.text;
  const hint = f === "weight" && v == null && !p.warm ? "Bodyweight" : null;
  const line = hint ?? " ";
  const txt = f === "weight" && v == null && !p.fields.includes("reps") ? "–" : fieldValueText(f, v);
  const sub = f === "weight" ? p.unit : f === "distance" ? p.distanceUnit ?? "km" : null;
  const a11yName = f === "rir" ? "RIR" : f === "weight" ? "Weight" : f === "reps" ? "Reps" : f === "time" ? "Time" : "Distance";
  return (
    <Pressable
      testID={TAB_IDS[f]} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${a11yName}${sub ? `, ${sub}` : ""}`} accessibilityValue={{ text: txt }} accessibilityHint={line.trim() || undefined}
      onPress={() => { if (!on) { Haptics.selectionAsync(); p.onSelect(f); } else if (!p.typing) p.onTyping(true); }}
      onLongPress={() => { Haptics.selectionAsync(); p.onAdjust(f, null); }}
      style={{ flex, alignItems: "center", paddingHorizontal: 2 }}>
      <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "center", gap: 4, maxWidth: "100%" }}>
        <Text weight="bold" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ fontSize: sm ? 34 : 40, lineHeight: sm ? 38 : 46, color: fg, fontVariant: ["tabular-nums"], flexShrink: 1 }}>{txt}{typing ? "▏" : ""}</Text>
        {sub && v != null ? <Text variant="label" tone="secondary" style={{ paddingBottom: sm ? 4 : 6 }}>{sub}</Text> : null}
      </View>
      <Text variant="label" tone={on ? "primary" : "secondary"}>{LABEL[f]}</Text>
      <View style={{ alignSelf: "stretch", marginHorizontal: 8, marginVertical: 4, height: 4, borderRadius: 2, backgroundColor: on ? c.accent : "transparent" }} />
      <Text variant="caption" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} tone="secondary">{line}</Text>
    </Pressable>
  );
}

/** -/+ around the ruler, one step a tap; holding repeats. */
function Adjuster({ f, value, ghost, cfg, onTap, onType, onChange }: { f: FieldKey; value: number | null; ghost: number | null; cfg: ReturnType<typeof stepOf>; onTap: () => void; onType: () => void; onChange: (v: number) => void }) {
  const { c } = useTheme();
  const rest = ghost ?? (f === "rir" ? 2 : 0);
  const vref = useRef(value); vref.current = value;
  const timers = useRef<{ t?: ReturnType<typeof setTimeout>; i?: ReturnType<typeof setInterval> }>({});
  const stop = () => { clearTimeout(timers.current.t); clearInterval(timers.current.i); };
  useEffect(() => stop, []);
  const bump = (dir: 1 | -1) => {
    const v = stepBy(vref.current ?? rest, dir, cfg.button, 0, cfg.max);
    if (v === vref.current) return;
    vref.current = v; onChange(v); Haptics.selectionAsync();
  };
  const hold = (dir: 1 | -1) => { bump(dir); timers.current.t = setTimeout(() => { timers.current.i = setInterval(() => bump(dir), 110); }, 500); };
  const name = f === "rir" ? "RIR" : f;
  // Called, not rendered as <B/>: a component made during render remounts on every change, and losing the button
  // mid-press loses onPressOut, which left hold-to-repeat running up to the maximum.
  const stepButton = ({ dir, label }: { dir: 1 | -1; label: string }) => (
    <Pressable testID={`session-${dir > 0 ? "plus" : "minus"}`} accessibilityRole="button" accessibilityLabel={`${dir > 0 ? "Increase" : "Decrease"} ${name} by ${num(cfg.button)}`} onPressIn={() => hold(dir)} onPressOut={stop}
      // VoiceOver activates without a press in or out
      onAccessibilityTap={() => bump(dir)}
      style={({ pressed }) => ({ width: 56, height: 56, borderRadius: radius.md, backgroundColor: pressed ? c.active : c.secondary, alignItems: "center", justifyContent: "center" })}>
      <Text variant="body" weight="bold" style={{ fontVariant: ["tabular-nums"] }}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      {stepButton({ dir: -1, label: `−${num(cfg.button)}` })}
      <Ruler testID="session-ruler" label={`${LABEL[f]} ruler`} value={value} rest={rest} ghost={ghost} min={0} max={cfg.max} step={cfg.step} tick={cfg.tick} pps={cfg.pps} labelEvery={cfg.labelEvery}
        plusAt={f === "rir" ? cfg.max : undefined} onTap={onTap} onPillPress={onType} onChange={onChange} />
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
        style={{ flex: 1, height: 48, borderRadius: radius.md, backgroundColor: c.secondary, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 8 }}>
        {run == null ? <Play size={20} color={c.text} /> : <Stop size={20} color={c.text} />}
        <Text variant="bodyStrong" style={{ fontVariant: ["tabular-nums"] }}>{run == null ? "Start stopwatch" : `${clock(elapsed)} Stop`}</Text>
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
  const decimal = field === "weight" || field === "distance" || field === "rir";
  const key = (k: string) => {
    Haptics.selectionAsync();
    let s = buf.current;
    if (k === "back") s = s == null ? "" : s.slice(0, -1);
    else if (k === ".") { if (!decimal) return; s = s == null ? "0." : s.includes(".") ? s : s + "."; }
    else s = (s == null || s === "0" ? "" : s) + k;
    if (s.length > 7) return;
    buf.current = s;
    if (field === "time") { const d = s.replace(/\D/g, "").padStart(1, "0"); const n = Number(d); onChange(Math.floor(n / 100) * 60 + (n % 100)); }
    else onChange(s === "" || s === "." ? null : field === "rir" ? Math.min(stepOf("rir", "lb").max, Number(s)) : Number(s));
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
        style={{ flex: 1, borderRadius: radius.md, backgroundColor: c.secondary, alignItems: "center", justifyContent: "center" }}>
        <Text variant="bodyStrong">Done</Text>
      </Pressable>
    </View>
  );
}
