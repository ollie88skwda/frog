import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect";
import type { ReactNode } from "react";
import { View, type ViewProps } from "react-native";
import { useTheme } from "../theme";

/** True on iOS 26+ (Liquid Glass). Everywhere else surfaces keep the solid brand style. */
export const glassOn: boolean = (() => { try { return isLiquidGlassAvailable(); } catch { return false; } })();

type Tone = "bg" | "surface" | "accent" | "soft" | "action";

/**
 * One glass surface for the whole app. iOS 26: real Liquid Glass tinted with the brand colour (alpha keeps text >= 4.5:1).
 * Older iOS / no glass: the same shape with the solid fallback colour. Never put opacity animations on an ancestor.
 */
export function Glass({ children, style, tone = "bg", interactive, clear, solid, ...rest }: ViewProps & {
  children?: ReactNode; tone?: Tone; interactive?: boolean; clear?: boolean;
  /** Fallback fill when glass is unavailable (defaults to the tone's palette colour). */ solid?: string;
}) {
  const { c, mode } = useTheme();
  const base = { bg: c.bg, surface: c.surface, accent: c.accent, soft: c.accentSoft, action: c.action }[tone];
  if (!glassOn) return <View {...rest} style={[{ backgroundColor: solid ?? base }, style]}>{children}</View>;
  // translucent brand tint over glass; opaque enough that body text over any content stays readable
  const alpha = tone === "action" ? "e6" : tone === "accent" ? "b3" : "cc";
  return (
    <GlassView {...rest} glassEffectStyle={clear ? "clear" : "regular"} tintColor={`${base}${alpha}`} isInteractive={interactive} colorScheme={mode === "night" ? "dark" : "light"} style={style}>
      {children}
    </GlassView>
  );
}
