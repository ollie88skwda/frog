"use no memo";
import { useState, type ReactNode } from "react";
import { TextInput, View, type StyleProp, type ViewStyle } from "react-native";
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
