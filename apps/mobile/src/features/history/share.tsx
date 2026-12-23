import React, { useRef, useState } from "react";
import * as Sharing from "expo-sharing";
import { File, Paths } from "expo-file-system";
import { Share } from "react-native";
import Svg, { G, Path, Rect, Text as SvgText } from "react-native-svg";
import type { ShareCard } from "../../engine/types";
import { day, fontFamily, night } from "../../theme";
import { FROG_BODY, FROG_GLINT, FROG_H, FROG_INK, FROG_TRANSFORM, FROG_W } from "./frog-mark";
import { wrapTitle } from "./logic";

export type Ground = "day" | "night" | "fern";
export const GROUNDS: { value: Ground; label: string }[] = [{ value: "day", label: "Paper" }, { value: "night", label: "Night" }, { value: "fern", label: "Fern" }];
const W = 1080, H = 1350;

function inks(g: Ground) {
  if (g === "night") return { bg: night.bg, fg: night.text, sub: night.text2, accent: night.accent, panel: night.surface };
  if (g === "fern") return { bg: day.accent, fg: day.onAccent, sub: day.text, accent: day.action, panel: day.accentSoft };
  return { bg: day.bg, fg: day.text, sub: day.text2, accent: day.accent, panel: day.subtle };
}

/** The share image: an SVG so it can be captured to PNG with no extra native module. 1080x1350, drawn scaled into `width`. */
export function ShareCardSvg({ card, ground, width, svgRef }: { card: ShareCard; ground: Ground; width: number; svgRef?: React.RefObject<Svg | null> }) {
  const k = inks(ground);
  const stats = card.stats.slice(0, 4);
  const lines = card.lines.slice(0, 8);
  const title = wrapTitle(card.title);
  return (
    <Svg ref={svgRef as never} width={width} height={(width * H) / W} viewBox={`0 0 ${W} ${H}`} accessibilityLabel={`Share card: ${card.title}`}>
      <Rect width={W} height={H} fill={k.bg} />
      <G transform={`translate(72, ${110 - (112 * FROG_H) / FROG_W / 2}) scale(${112 / FROG_W})`}>
        <G transform={FROG_TRANSFORM}>
          {FROG_INK.map((d, i) => <Path key={`i${i}`} d={d} fill={ground === "night" ? night.text : day.text} />)}
          {FROG_BODY.map((d, i) => <Path key={`b${i}`} d={d} fill={ground === "fern" ? day.accentSoft : k.accent} />)}
          {FROG_GLINT.map((d, i) => <Path key={`g${i}`} d={d} fill={k.bg} />)}
        </G>
      </G>
      <SvgText x={204} y={124} fontSize={44} fontFamily={fontFamily.semibold} fill={k.fg}>Frog</SvgText>
      {title.map((t, i) => (
        <SvgText key={i} x={72} y={330 - (title.length - 1 - i) * 110} fontSize={104} fontFamily={fontFamily.bold} fill={k.fg}>{t}</SvgText>
      ))}
      {stats.map((s, i) => {
        const x = 72 + (i % 2) * 480, y = 420 + Math.floor(i / 2) * 210;
        return (
          <React.Fragment key={s.label}>
            <Rect x={x} y={y} width={456} height={186} rx={32} fill={k.panel} />
            <SvgText x={x + 36} y={y + 66} fontSize={36} fontFamily={fontFamily.medium} fill={k.sub}>{s.label}</SvgText>
            <SvgText x={x + 36} y={y + 148} fontSize={72} fontFamily={fontFamily.bold} fill={k.fg}>{s.value}</SvgText>
          </React.Fragment>
        );
      })}
      {lines.map((l, i) => (
        <SvgText key={i} x={72} y={900 + i * 56} fontSize={40} fontFamily={fontFamily.regular} fill={k.fg}>{l.length > 40 ? `${l.slice(0, 39)}…` : l}</SvgText>
      ))}
    </Svg>
  );
}
/** Capture the Svg to a PNG in cache and open the iOS share sheet. Returns an error message or null. */
export function useShareImage() {
  const ref = useRef<Svg | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function share(name: string) {
    setBusy(true); setError(null);
    try {
      const svg = ref.current as unknown as { toDataURL: (cb: (b64: string) => void, o?: object) => void } | null;
      if (!svg) throw new Error("Card not ready.");
      const b64 = await new Promise<string>((res) => svg.toDataURL(res, { width: W, height: H }));
      const file = new File(Paths.cache, `${name}.png`);
      file.create({ overwrite: true, intermediates: true });
      file.write(b64, { encoding: "base64" });
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(file.uri, { mimeType: "image/png", UTI: "public.png", dialogTitle: "Share workout" });
      else await Share.share({ url: file.uri });
    } catch (e) { setError(e instanceof Error ? e.message : "Could not share the image."); }
    setBusy(false);
  }
  return { ref, share, busy, error };
}
