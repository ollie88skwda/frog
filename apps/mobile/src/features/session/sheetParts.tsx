// Shared bits for the session sheets (rows, steppers, error text). Kit + theme tokens only.
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import type { Icon } from "phosphor-react-native";
import type { EngineError } from "../../engine";
import { hit, radius, useTheme } from "../../theme";
import { Text } from "../../ui";

export const errMsg = (e: unknown) => {
  const x = e as Partial<EngineError> | null;
  return x && typeof x.message === "string" ? `${x.message}${x.next ? ` ${x.next}` : ""}` : "Something went wrong. Try again.";
};
export const errCode = (e: unknown) => (e as Partial<EngineError> | null)?.code;

/** Menu row, 52 high: icon, label, current value right. */
export function Row({ icon: I, label, value, onPress, danger, testID, right }: { icon?: Icon; label: string; value?: string; onPress?: () => void; danger?: boolean; testID?: string; right?: ReactNode }) {
  const { c } = useTheme();
  const fg = danger ? c.danger : c.text;
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={value ? `${label}, ${value}` : label} onPress={onPress}
      style={({ pressed }) => ({ minHeight: 52, paddingHorizontal: 14, borderRadius: radius.md, flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: pressed ? c.hover : c.subtle })}>
      {I ? <I size={22} color={fg} weight="regular" /> : null}
      <Text style={{ flex: 1, color: fg }} numberOfLines={1}>{label}</Text>
      {right ?? (value ? <Text variant="label" tone="secondary" numberOfLines={1} style={{ maxWidth: "50%" }}>{value}</Text> : null)}
    </Pressable>
  );
}

export function Stepper({ label, onMinus, onPlus }: { label: string; onMinus: () => void; onPlus: () => void }) {
  const { c } = useTheme();
  const b = (t: string, f: () => void, name: string) => (
    <Pressable accessibilityRole="button" accessibilityLabel={name} onPress={f} style={({ pressed }) => ({ width: hit, height: hit, borderRadius: radius.md, backgroundColor: c.secondary, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.7 : 1 })}>
      <Text variant="bodyStrong" style={{ color: c.onSecondary }}>{t}</Text>
    </Pressable>
  );
  return <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>{b("−", onMinus, `${label} minus`)}{b("+", onPlus, `${label} plus`)}</View>;
}

/** Label + value + stepper line (52 high). */
export function ValueRow({ label, value, onMinus, onPlus, testID }: { label: string; value: string; onMinus: () => void; onPlus: () => void; testID?: string }) {
  const { c } = useTheme();
  return (
    <View testID={testID} style={{ minHeight: 52, paddingLeft: 14, paddingRight: 6, borderRadius: radius.md, flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: c.subtle }}>
      <Text style={{ flex: 1 }} numberOfLines={1}>{label}</Text>
      <Text variant="num" style={{ minWidth: 56, textAlign: "right" }}>{value}</Text>
      <Stepper label={label} onMinus={onMinus} onPlus={onPlus} />
    </View>
  );
}

export const Label = ({ children }: { children: string }) => <Text variant="label" tone="secondary" style={{ marginTop: 4 }}>{children}</Text>;
export const Wrap = ({ children }: { children: ReactNode }) => <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{children}</View>;
