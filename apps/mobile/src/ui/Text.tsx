import { Children, createContext, type ReactNode, useContext, useState } from "react";
import { Pressable, Text as RNText, useWindowDimensions, View, type TextProps } from "react-native";
import { fontFamily, type Variant, type Palette, type Font, useTheme, type } from "../theme";

export type Tone = "primary" | "secondary" | "accent" | "danger" | "success" | "attn" | "disabled" | "inverse";
export function toneColor(c: Palette, t: Tone) {
  return { primary: c.text, secondary: c.text2, accent: c.accentText, danger: c.danger, success: c.success, attn: c.attn, disabled: c.disabled, inverse: c.onAction }[t];
}

/** Largest text growth inside fixed-height controls (logger, workout bar), where bigger text would be cut off. */
export const TextScaleCap = createContext<number | undefined>(undefined);

/** Text grows to twice its size with the phone's setting. Titles start big, so they grow less and leave room for the rest. */
const GROW: Partial<Record<Variant, number>> = { display: 1.4, title: 1.5, num: 1.5, numLg: 1.4, heading: 1.7 };
const GROW_MAX = 2;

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
  const max = Math.min(GROW[variant] ?? GROW_MAX, cap ?? GROW_MAX, fit ?? GROW_MAX);
  return <RNText maxFontSizeMultiplier={max} numberOfLines={lines} {...p} style={[t, { fontFamily: fontFamily[weight ?? font], color: toneColor(c, tone) }, style]}>{children}</RNText>;
}

/*
 * Overflow rules, one component per kind of text (docs/DECISIONS.md, 2026-12-22):
 * TitleName and ListName for names, Figure for numbers, NoteText for what the user wrote.
 * Everything else wraps in full; a tight one-line spot uses numberOfLines={1}.
 */

/** Exercise or routine name as a title: two lines, then one size smaller, then "...". Put nothing beside it. */
export function TitleName({ children, testID, from = "display", lines: max = 2 }: { children: string; testID?: string; from?: "display" | "title"; /** 3 where no other place shows the full name */ lines?: number }) {
  const { width, fontScale } = useWindowDimensions();
  const scale = Math.min(fontScale, 1.3);
  // Geologica averages ~0.56 em per character at these weights; long words waste the end of a line.
  const lines = (size: number) => (children.length * size * scale * 0.56) / (width - 48);
  const longest = Math.max(0, ...children.split(/[\s-]+/).map((w) => w.length));
  const tiny = max > 2 && from === "display" && lines(type.title.fontSize ?? 22) > 2.6;
  const small = lines(type[from].fontSize ?? 28) > 1.8 || longest * (type[from].fontSize ?? 28) * scale * 0.6 > width - 40;
  return (
    <Text testID={testID} variant={tiny ? "heading" : small ? (from === "display" ? "title" : "heading") : from} numberOfLines={max} maxFontSizeMultiplier={1.3} accessibilityRole="header" accessibilityLabel={children}>
      {children}
    </Text>
  );
}

/** Name in a list: wraps to three lines and the row grows, so names that differ at the end stay apart. */
export function ListName({ children, variant = "bodyStrong", ...p }: Parameters<typeof Text>[0]) {
  return <Text variant={variant} numberOfLines={3} {...p}>{children}</Text>;
}

/** A number with its unit: never cut, never split. The text beside it gives way. */
export function Figure({ children, style, ...p }: Parameters<typeof Text>[0]) {
  const text = typeof children === "string" ? children.replace(/ /g, "\u00a0") : children;
  return <Text variant="bodyStrong" {...p} style={[{ flexShrink: 0, fontVariant: ["tabular-nums"] }, style]}>{text}</Text>;
}

/** What the user wrote: three lines, then "More". */
export function NoteText({ children, ...p }: Omit<Parameters<typeof Text>[0], "children"> & { children: string }) {
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  return (
    <View>
      <Text tone="secondary" {...p} numberOfLines={open ? undefined : 3}>{children}</Text>
      {/* measured out of sight: a cut Text does not say that it was cut */}
      <View pointerEvents="none" accessibilityElementsHidden style={{ position: "absolute", left: 0, right: 0, opacity: 0 }}>
        <Text {...p} onTextLayout={(e) => setLong(e.nativeEvent.lines.length > 3)}>{children}</Text>
      </View>
      {long ? (
        <Pressable accessibilityRole="button" accessibilityLabel={open ? "Show less" : "Show the whole note"} onPress={() => setOpen(!open)} style={{ minHeight: 44, justifyContent: "center", alignSelf: "flex-start", paddingRight: 16 }}>
          <Text variant="label" tone="accent">{open ? "Less" : "More"}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
