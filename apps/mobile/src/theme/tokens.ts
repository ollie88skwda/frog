import type { TextStyle } from "react-native";

/** Web corner roles: controls and chips 8 (sm/md), panels, menus and dialogs 12 (lg/xl). */
export const radius = { xs: 4, sm: 8, md: 8, lg: 12, xl: 12, full: 9999 } as const;
export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40, 12: 48 } as const;
/** The one side margin: screens, sheets, workout. */
export const gutter = 20;
/** Edge of cards, groups and rows, so neighbours never blend. */
export const edge = 1;
export const hit = 44; // minimum touch target (pt)
/** Clearance under tab-screen content for the floating glass tab bar (bar top sits ~80pt above the bottom safe edge). */
export const TAB_BAR_CLEAR = 84;
export const motion = { instant: 100, fast: 150, base: 200, sheetIn: 280, sheetOut: 200 } as const;

export type Font = "regular" | "medium" | "semibold" | "bold";
export const fontFamily: Record<Font, string> = {
  regular: "Geologica_400Regular",
  medium: "Geologica_500Medium",
  semibold: "Geologica_600SemiBold",
  bold: "Geologica_700Bold",
};

/** Web scale and weights (label 600, heading 700, tracking -0.025em). Body >= 17, nothing under 13. */
export type Variant = "display" | "title" | "heading" | "body" | "bodyStrong" | "label" | "caption" | "num" | "numLg";
export const type: Record<Variant, TextStyle & { font: Font }> = {
  display: { fontSize: 28, lineHeight: 34, font: "semibold", letterSpacing: -0.7 },
  title: { fontSize: 22, lineHeight: 29, font: "bold", letterSpacing: -0.55 },
  heading: { fontSize: 17, lineHeight: 26, font: "bold", letterSpacing: -0.4 },
  body: { fontSize: 17, lineHeight: 24, font: "regular" },
  bodyStrong: { fontSize: 17, lineHeight: 24, font: "semibold" },
  label: { fontSize: 15, lineHeight: 22, font: "semibold" },
  caption: { fontSize: 13, lineHeight: 18, font: "regular" },
  num: { fontSize: 22, lineHeight: 29, font: "semibold", fontVariant: ["tabular-nums"] },
  numLg: { fontSize: 28, lineHeight: 34, font: "bold", fontVariant: ["tabular-nums"] },
};
