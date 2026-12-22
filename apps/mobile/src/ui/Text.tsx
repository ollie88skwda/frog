import { Children, createContext, type ReactNode, useContext } from "react";
import { Text as RNText, useWindowDimensions, type TextProps } from "react-native";
import { fontFamily, type Variant, type Palette, type Font, useTheme, type } from "../theme";

export type Tone = "primary" | "secondary" | "accent" | "danger" | "success" | "attn" | "disabled" | "inverse";
export function toneColor(c: Palette, t: Tone) {
  return { primary: c.text, secondary: c.text2, accent: c.accentText, danger: c.danger, success: c.success, attn: c.attn, disabled: c.disabled, inverse: c.onAction }[t];
}

/** Largest text growth inside fixed-height controls (logger, workout bar), where bigger text would be cut off. */
export const TextScaleCap = createContext<number | undefined>(undefined);

/** iOS splits a word that is wider than its line. The growth at which the longest word still fits `width`, never below 1. */
export function wordCap(children: ReactNode, fontSize: number, width: number): number | undefined {
  const s = Children.toArray(children).filter((x) => typeof x === "string" || typeof x === "number").join("");
  const longest = Math.max(0, ...s.split(/[\s-]+/).map((w) => w.length));
  return longest ? Math.max(1, width / (longest * fontSize * 0.64)) : undefined;
}

export function Text({ variant = "body", tone = "primary", weight, style, numberOfLines, wordWidth, children, ...p }: TextProps & { wordWidth?: number; variant?: Variant; tone?: Tone; weight?: Font }) {
  const { c } = useTheme();
  const { font, ...t } = type[variant];
  const cap = useContext(TextScaleCap);
  // At the accessibility sizes one line holds a word or two, so single-line text may wrap once instead of being cut.
  const { fontScale, width } = useWindowDimensions();
  const lines = numberOfLines === 1 && cap == null && fontScale > 1.35 ? 2 : numberOfLines;
  const fit = fontScale > 1.35 ? wordCap(children, t.fontSize ?? 17, wordWidth ?? width - 72) : undefined;
  const max = cap == null ? fit : fit == null ? cap : Math.min(cap, fit);
  return <RNText maxFontSizeMultiplier={max} numberOfLines={lines} {...p} style={[t, { fontFamily: fontFamily[weight ?? font], color: toneColor(c, tone) }, style]}>{children}</RNText>;
}
