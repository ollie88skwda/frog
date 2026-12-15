// Frog schematic body map (shared figure geometry with the web share card), intensity = region sets.
import { useState } from "react";
import { Pressable, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { radius, useTheme } from "../../theme";
import { Text } from "../../ui";

const PART: Record<string, string> = {
  leftShoulder: "M8,44 L16,44 L16,64 L8,64 Z", rightShoulder: "M64,44 L56,44 L56,64 L64,64 Z",
  chest: "M16,44 L56,44 L56,64 L16,64 Z", core: "M16,64 L56,64 L54,90 L18,90 Z", back: "M16,44 L56,44 L56,90 L16,90 Z",
  leftArm: "M8,64 L16,64 L15,90 L9,90 Z", rightArm: "M64,64 L56,64 L57,90 L63,90 Z",
  leftLeg: "M10,90 L34,90 L34,102 Q34,114 22,114 Q10,112 10,100 Z", rightLeg: "M62,90 L38,90 L38,102 Q38,114 50,114 Q62,112 62,100 Z",
};
const NEUTRAL = ["M27,44 L27,38 L30,38 L32,24 L36,33 L40,24 L42,38 L45,38 L45,44 Z", "M8,114 L64,114 L64,118 L8,118 Z"];
export type Region = "chest" | "back" | "legs" | "shoulders" | "arms" | "core";
const FRONT: Partial<Record<Region, string[]>> = { shoulders: ["leftShoulder", "rightShoulder"], chest: ["chest"], core: ["core"], arms: ["leftArm", "rightArm"], legs: ["leftLeg", "rightLeg"] };
const BACK: Partial<Record<Region, string[]>> = { shoulders: ["leftShoulder", "rightShoulder"], back: ["back"], arms: ["leftArm", "rightArm"], legs: ["leftLeg", "rightLeg"] };
export const REGION_LABEL: Record<Region, string> = { chest: "Chest", back: "Back", legs: "Legs", shoulders: "Shoulders", arms: "Arms", core: "Core" };
const ORDER: Region[] = ["chest", "back", "shoulders", "arms", "core", "legs"];

function Figure({ title, map, sets, max, onPick, sel }: { title: string; map: Partial<Record<Region, string[]>>; sets: Record<Region, number>; max: number; onPick: (r: Region) => void; sel: Region | null }) {
  const { c } = useTheme();
  return (
    <View style={{ flex: 1, alignItems: "center", gap: 4 }}>
      <Svg width="100%" style={{ aspectRatio: 72 / 132 }} viewBox="0 0 72 132">
        {NEUTRAL.map((d, i) => <Path key={i} d={d} fill={c.hover} />)}
        {(Object.keys(map) as Region[]).flatMap((r) => (map[r] ?? []).map((p) => {
          const v = sets[r];
          const op = v <= 0 ? 0 : 0.2 + 0.8 * Math.min(1, v / max);
          return <Path key={`h${p}`} d={PART[p]!} fill={c.chartMark} fillOpacity={op} stroke={sel === r ? c.text : "none"} strokeWidth={sel === r ? 1.5 : 0} onPress={() => onPick(r)} />;
        }))}
      </Svg>
      <Text variant="caption" tone="secondary">{title}</Text>
    </View>
  );
}

export function BodyHeatMap({ regionSets, testID }: { regionSets: Record<Region, number>; testID?: string }) {
  const { c } = useTheme();
  const [sel, setSel] = useState<Region | null>(null);
  const max = Math.max(1, ...Object.values(regionSets));
  const f = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
  return (
    <View testID={testID} style={{ gap: 12 }}>
      <View style={{ flexDirection: "row", gap: 16, paddingHorizontal: 24 }}>
        <Figure title="Front" map={FRONT} sets={regionSets} max={max} onPick={setSel} sel={sel} />
        <Figure title="Back" map={BACK} sets={regionSets} max={max} onPick={setSel} sel={sel} />
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {ORDER.map((r) => (
          <Pressable key={r} testID={`heatmap-chip-${r}`} accessibilityRole="button" accessibilityState={{ selected: sel === r }} accessibilityLabel={`${REGION_LABEL[r]} ${f(regionSets[r])} sets`} onPress={() => setSel(r)}
            style={{ minHeight: 44, paddingHorizontal: 14, borderRadius: radius.full, justifyContent: "center", backgroundColor: sel === r ? c.accentSelected : c.hover }}>
            <Text variant="label">{REGION_LABEL[r]} <Text variant="label" tone="secondary">{f(regionSets[r])}</Text></Text>
          </Pressable>
        ))}
      </View>
      {sel ? <Text testID="heatmap-readout" variant="bodyStrong">{REGION_LABEL[sel]} · {f(regionSets[sel])} sets</Text> : null}
    </View>
  );
}
