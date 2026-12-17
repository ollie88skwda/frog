import type { TextStyle } from "react-native";

export const radius = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, full: 9999 } as const;
export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40, 12: 48 } as const;
export const hit = 44; // minimum touch target (pt)
export const motion = { instant: 100, fast: 150, base: 200, sheetIn: 280, sheetOut: 200 } as const;

export type Font = "regular" | "medium" | "semibold" | "bold";
export const fontFamily: Record<Font, string> = {
  regular: "Geologica_400Regular",
  medium: "Geologica_500Medium",
  semibold: "Geologica_600SemiBold",
  bold: "Geologica_700Bold",
};

/** Phone readability: body >= 17, nothing under 13. */
export type Variant = "display" | "title" | "heading" | "body" | "bodyStrong" | "label" | "caption" | "num" | "numLg";
export const type: Record<Variant, TextStyle & { font: Font }> = {
  display: { fontSize: 34, lineHeight: 40, font: "bold", letterSpacing: -0.4 },
  title: { fontSize: 28, lineHeight: 34, font: "bold", letterSpacing: -0.3 },
  heading: { fontSize: 20, lineHeight: 26, font: "semibold" },
  body: { fontSize: 17, lineHeight: 24, font: "regular" },
  bodyStrong: { fontSize: 17, lineHeight: 24, font: "semibold" },
  label: { fontSize: 15, lineHeight: 20, font: "medium" },
  caption: { fontSize: 13, lineHeight: 18, font: "regular" },
  num: { fontSize: 22, lineHeight: 28, font: "semibold", fontVariant: ["tabular-nums"] },
  numLg: { fontSize: 34, lineHeight: 40, font: "bold", fontVariant: ["tabular-nums"] },
};

/** Clearance under tab-screen content for the floating glass tab bar (bar top sits ~80pt above the bottom safe edge). */
export const TAB_BAR_CLEAR = 84;
