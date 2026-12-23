import { useState, type Ref } from "react";
import { TextInput, View, type TextInputInstance, type TextInputProps } from "react-native";
import { fontFamily, useTheme } from "../theme";
import { Text } from "./Text";

/** The one place a line is allowed: the field underline (WCAG 1.4.11 contrast). */
export function TextField({ label, error, ...p }: TextInputProps & { label: string; error?: string; ref?: Ref<TextInputInstance> }) {
  const { c } = useTheme();
  const [focus, setFocus] = useState(false);
  return (
    <View style={{ gap: 4 }}>
      <Text variant="label" tone="secondary">{label}</Text>
      <TextInput
        accessibilityLabel={label} maxFontSizeMultiplier={2} placeholderTextColor={c.text2} selectionColor={c.accentText}
        {...p} onFocus={(e) => { setFocus(true); p.onFocus?.(e); }} onBlur={(e) => { setFocus(false); p.onBlur?.(e); }}
        style={[{ minHeight: 48, fontSize: 17, fontFamily: fontFamily.regular, color: c.text, borderBottomWidth: focus ? 2 : 1, borderBottomColor: error ? c.danger : focus ? c.focus : c.field }, p.style]}
      />
      {error ? <Text variant="caption" tone="danger">{error}</Text> : null}
    </View>
  );
}
