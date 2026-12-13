import { Text as RNText, type TextProps } from "react-native";
import { fontFamily, type Variant, type Palette, type Font, useTheme, type } from "../theme";

export type Tone = "primary" | "secondary" | "accent" | "danger" | "success" | "attn" | "disabled" | "inverse";
export function toneColor(c: Palette, t: Tone) {
  return { primary: c.text, secondary: c.text2, accent: c.accentText, danger: c.danger, success: c.success, attn: c.attn, disabled: c.disabled, inverse: c.onAction }[t];
}

export function Text({ variant = "body", tone = "primary", weight, style, ...p }: TextProps & { variant?: Variant; tone?: Tone; weight?: Font }) {
  const { c } = useTheme();
  const { font, ...t } = type[variant];
  return <RNText {...p} style={[t, { fontFamily: fontFamily[weight ?? font], color: toneColor(c, tone) }, style]} />;
}
