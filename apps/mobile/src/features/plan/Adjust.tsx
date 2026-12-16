"use no memo";
import { Pressable, TextInput, View } from "react-native";
import { fontFamily, radius, useTheme } from "../../theme";
import { Text } from "../../ui";

export const WEIGHT_DELTAS = [-5, -1, 1, 5] as const;
export const REPS_DELTAS = [-2, -1, 1, 2] as const;
export const REPS_DELTAS_COMPACT = [-1, 1] as const;

const bump = (raw: string, d: number, integer: boolean) => {
  const n = Number.parseFloat(raw);
  const next = Math.max(0, (Number.isFinite(n) ? n : 0) + d);
  return integer ? String(Math.round(next)) : String(Math.round(next * 100) / 100);
};

/** Routine-editor field with +/- chips either side of a typeable value (web AdjustField). Same value text rules as NumField. */
export function AdjustField({ label, value, onChange, deltas, integer, hint, testID, compact }: {
  label: string; value: string; onChange: (v: string) => void; deltas: readonly number[]; integer?: boolean; hint?: string; testID?: string; compact?: boolean;
}) {
  const { c } = useTheme();
  const neg = deltas.filter((d) => d < 0), pos = deltas.filter((d) => d > 0);
  const chip = (d: number) => (
    <Pressable key={d} testID={testID ? `${testID}-${d < 0 ? "m" : "p"}${Math.abs(d)}` : undefined} accessibilityRole="button" accessibilityLabel={`${label} ${d > 0 ? "plus" : "minus"} ${Math.abs(d)}`}
      onPress={() => onChange(bump(value, d, !!integer))}
      style={({ pressed }) => ({ minWidth: compact ? 40 : 44, minHeight: 44, borderRadius: radius.md, alignItems: "center", justifyContent: "center", backgroundColor: pressed ? c.field : c.hover })}>
      <Text variant="label" weight="semibold" style={{ fontVariant: ["tabular-nums"] }}>{d > 0 ? `+${d}` : `−${Math.abs(d)}`}</Text>
    </Pressable>
  );
  return (
    <View style={{ gap: 2, flex: compact ? 1 : undefined }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <Text variant="caption" tone="secondary" numberOfLines={1}>{label}</Text>
        {hint ? <Text variant="caption" tone="secondary" numberOfLines={1}>{hint}</Text> : null}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
        {neg.map(chip)}
        <TextInput testID={testID} accessibilityLabel={label} value={value} onChangeText={(t) => onChange(integer ? t.replace(/[^0-9]/g, "") : t.replace(/[^0-9.]/g, ""))} placeholder="–" placeholderTextColor={c.text2}
          keyboardType={integer ? "number-pad" : "decimal-pad"} selectTextOnFocus selectionColor={c.accentText}
          style={{ flex: 1, minWidth: 48, minHeight: 48, borderRadius: radius.sm, textAlign: "center", fontSize: 18, fontFamily: fontFamily.medium, fontVariant: ["tabular-nums"], color: c.text, backgroundColor: c.hover }} />
        {pos.map(chip)}
      </View>
    </View>
  );
}
