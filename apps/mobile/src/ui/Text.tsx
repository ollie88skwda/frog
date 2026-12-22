import { createContext, useContext } from "react";
import { Text as RNText, useWindowDimensions, type TextProps } from "react-native";
import { fontFamily, type Variant, type Palette, type Font, useTheme, type } from "../theme";

export type Tone = "primary" | "secondary" | "accent" | "danger" | "success" | "attn" | "disabled" | "inverse";
export function toneColor(c: Palette, t: Tone) {
  return { primary: c.text, secondary: c.text2, accent: c.accentText, danger: c.danger, success: c.success, attn: c.attn, disabled: c.disabled, inverse: c.onAction }[t];
}

/** Largest text growth inside fixed-height controls (logger, workout bar), where bigger text would be cut off. */
export const TextScaleCap = createContext<number | undefined>(undefined);

export function Text({ variant = "body", tone = "primary", weight, style, numberOfLines, ...p }: TextProps & { variant?: Variant; tone?: Tone; weight?: Font }) {
  const { c } = useTheme();
  const { font, ...t } = type[variant];
  const cap = useContext(TextScaleCap);
  // At the accessibility sizes one line holds a word or two, so single-line text may wrap once instead of being cut.
  const { fontScale } = useWindowDimensions();
  const lines = numberOfLines === 1 && cap == null && fontScale > 1.35 ? 2 : numberOfLines;
  return <RNText maxFontSizeMultiplier={cap} numberOfLines={lines} {...p} style={[t, { fontFamily: fontFamily[weight ?? font], color: toneColor(c, tone) }, style]} />;
}
