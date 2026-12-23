"use no memo";
import { Check } from "phosphor-react-native";
import { useState, type ReactNode } from "react";
import { Pressable, TextInput, View, type StyleProp, type ViewStyle } from "react-native";
import type { EngineError } from "../../engine";
import { edge, fontFamily, radius, useTheme } from "../../theme";
import { Text, useToast } from "../../ui";

export const errMsg = (e: unknown) => {
  const x = e as Partial<EngineError> | undefined;
  return x?.message ? `${x.message}${x.next ? ` ${x.next}` : ""}` : "Something went wrong.";
};

/** Run an engine write; toast the actionable error instead of crashing. Returns undefined on failure. */
export function useAttempt() {
  const toast = useToast();
  return function attempt<T>(fn: () => T, fail?: string): T | undefined {
    try { return fn(); } catch (e) { toast(fail ? `${fail} ${errMsg(e)}` : errMsg(e)); return undefined; }
  };
}

/** Compact numeric input with a 13pt label above (>=44pt tall). */
export function NumField({ label, value, onChange, placeholder, testID, flex = 1, keyboard = "decimal-pad", error }: {
  label: string; value: string; onChange: (v: string) => void; placeholder?: string; testID?: string; flex?: number; keyboard?: "decimal-pad" | "number-pad" | "default"; error?: boolean;
}) {
  const { c } = useTheme();
  const [focus, setFocus] = useState(false);
  return (
    <View style={{ flex, minWidth: 84, gap: 2 }}>
      <Text variant="caption" tone="secondary" numberOfLines={1}>{label}</Text>
      <TextInput
        testID={testID} accessibilityLabel={label} value={value} onChangeText={onChange} placeholder={placeholder ?? "–"} placeholderTextColor={c.text2}
        keyboardType={keyboard} selectTextOnFocus onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} selectionColor={c.accentText}
        style={{ minHeight: 48, borderRadius: radius.sm, paddingHorizontal: 12, fontSize: 17, fontFamily: fontFamily.medium, fontVariant: ["tabular-nums"], color: c.text, backgroundColor: c.hover, borderWidth: focus ? 2 : 1, borderColor: error ? c.danger : focus ? c.focus : c.field }}
      />
    </View>
  );
}

/** Tappable menu row (>=48pt) for sheets; checkmark when selected. */
export function MenuRow({ label, sub, onPress, selected, danger, disabled, icon, testID }: {
  label: string; sub?: string; onPress: () => void; selected?: boolean; danger?: boolean; disabled?: boolean; icon?: ReactNode; testID?: string;
}) {
  const { c } = useTheme();
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled, selected: !!selected }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [{ minHeight: 56, flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8, paddingHorizontal: 16, borderRadius: radius.lg, borderWidth: edge, borderColor: selected ? c.accentText : c.border, backgroundColor: selected ? c.accentSoft : c.surface, opacity: disabled ? 0.45 : 1 }, pressed && { backgroundColor: c.hover }]}>
      {icon}
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong" tone={danger ? "danger" : "primary"}>{label}</Text>
        {sub ? <Text variant="label" tone="secondary">{sub}</Text> : null}
      </View>
      {selected ? <Check size={22} color={c.accentText} weight="bold" /> : null}
    </Pressable>
  );
}

export function Block({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { c } = useTheme();
  return <View style={[{ backgroundColor: c.surface, borderRadius: radius.lg, borderWidth: edge, borderColor: c.border, padding: 16, gap: 12 }, style]}>{children}</View>;
}

export function Pill({ label, tone = "neutral" }: { label: string; tone?: "neutral" | "accent" | "attn" }) {
  const { c } = useTheme();
  const bg = tone === "accent" ? c.accentSoft : tone === "attn" ? c.attnSoft : c.hover;
  return (
    <View style={{ alignSelf: "flex-start", minHeight: 24, paddingHorizontal: 8, justifyContent: "center", borderRadius: radius.xs, backgroundColor: bg }}>
      <Text variant="caption" tone={tone === "accent" ? "accent" : tone === "attn" ? "attn" : "secondary"} weight="medium">{label}</Text>
    </View>
  );
}

export function Switch2({ label, value, onChange, testID, sub, first }: { /** first in its card: no line above. */ first?: boolean; label: string; value: boolean; onChange: (v: boolean) => void; testID?: string; sub?: string }) {
  const { c } = useTheme();
  return (
    <Pressable testID={testID} accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: value }} onPress={() => onChange(!value)} style={{ minHeight: 56, flexDirection: "row", alignItems: "center", gap: 12, paddingTop: first ? 0 : 12, borderTopWidth: first ? 0 : edge, borderColor: c.border }}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyStrong">{label}</Text>
        {sub ? <Text variant="label" weight="regular" tone="secondary">{sub}</Text> : null}
      </View>
      <View style={{ width: 52, height: 32, borderRadius: 16, padding: 3, backgroundColor: value ? c.accent : c.field, alignItems: value ? "flex-end" : "flex-start" }}>
        <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: c.surface }} />
      </View>
    </Pressable>
  );
}
