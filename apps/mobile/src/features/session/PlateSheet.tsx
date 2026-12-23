import { CaretDown, CaretRight } from "phosphor-react-native";
import { useState } from "react";
import { ScrollView, View } from "react-native";
import { useCall, type PlateConfig, type SessionView, type WeightUnit } from "../../engine";
import { Chip, MenuRow, Sheet, Text, useToast, Stepper } from "../../ui";
import { hit, radius, useTheme } from "../../theme";
import { fmtNum, kgToUnit } from "./units";
import { DEFAULT_PLATES, PLATE_CHOICES, platesPerSide } from "./plates";
import { errMsg, Label, Wrap } from "./sheetParts";

export { platesPerSide };

const cfgFor = (pc: PlateConfig | null, u: WeightUnit) => {
  const d = DEFAULT_PLATES[u];
  return u === "lb" ? { bar: pc?.barLb ?? d.bar, plates: pc?.platesLb ?? [...d.plates] } : { bar: pc?.barKg ?? d.bar, plates: pc?.platesKg ?? [...d.plates] };
};

export function PlateSheet({ visible, view, weightKg, unit, onClose }: { visible: boolean; view: SessionView; weightKg: number | null; unit: WeightUnit; onClose: () => void }) {
  const { c } = useTheme();
  const call = useCall();
  const toast = useToast();
  const [manage, setManage] = useState(false);
  const [local, setLocal] = useState<PlateConfig | null>(null);
  const pc = local ?? view.plateConfig;
  const { bar, plates } = cfgFor(pc, unit);
  const total = kgToUnit(weightKg, unit);
  const res = total != null ? platesPerSide(total, bar, plates) : null;

  const save = (nextBar: number, nextPlates: number[]) => {
    const base: PlateConfig = pc ?? { barKg: DEFAULT_PLATES.kg.bar, platesKg: [...DEFAULT_PLATES.kg.plates], barLb: DEFAULT_PLATES.lb.bar, platesLb: [...DEFAULT_PLATES.lb.plates] };
    const sorted = [...nextPlates].sort((a, b) => b - a);
    const next: PlateConfig = unit === "lb" ? { ...base, barLb: nextBar, platesLb: sorted } : { ...base, barKg: nextBar, platesKg: sorted };
    try { call("prefs.update", { patch: { plateConfig: next } }); setLocal(next); } catch (e) { toast(errMsg(e)); }
  };
  const step = unit === "lb" ? 5 : 2.5;
  const toggle = (p: number) => save(bar, plates.includes(p) ? plates.filter((x) => x !== p) : [...plates, p]);

  return (
    <Sheet visible={visible} onClose={onClose} title="Plate calculator">
      <ScrollView testID="session-plates" showsVerticalScrollIndicator={false}>
        <View style={{ gap: 12 }}>
          <View style={{ padding: 16, borderRadius: radius.md, backgroundColor: c.subtle, gap: 8 }}>
            <Text variant="num">{total != null ? `${fmtNum(total)} ${unit}` : "No weight"}</Text>
            {res == null ? <Text tone="secondary">Set a weight to see plates.</Text>
              : res.belowBar ? <Text tone="secondary">Below the {fmtNum(bar)} {unit} bar.</Text>
              : <>
                <Text variant="label" tone="secondary">Per side, bar {fmtNum(bar)} {unit}</Text>
                <Wrap>
                  {res.plates.length ? res.plates.map((p, i) => (
                    <View key={i} style={{ minHeight: hit, minWidth: hit, paddingHorizontal: 12, borderRadius: radius.md, backgroundColor: c.accentSelected, alignItems: "center", justifyContent: "center" }}>
                      <Text variant="bodyStrong" tone="accent">{fmtNum(p)}</Text>
                    </View>
                  )) : <Text>Just the bar</Text>}
                </Wrap>
                {res.remainder > 0 ? <Text variant="label" tone="attn">{fmtNum(res.remainder)} {unit} can't be made with your plates.</Text> : null}
              </>}
          </View>
          <MenuRow testID="plates-manage" label="Bar and plates" icon={manage ? CaretDown : CaretRight} onPress={() => setManage(!manage)} />
          {manage ? (
            <View style={{ gap: 8 }}>
              <Stepper label={`Bar (${unit})`} value={fmtNum(bar)} onMinus={() => save(Math.max(0, bar - step), plates)} onPlus={() => save(bar + step, plates)} />
              <Label>Plates you have</Label>
              <Wrap>{PLATE_CHOICES[unit].map((p) => <Chip key={p} label={fmtNum(p)} selected={plates.includes(p)} onPress={() => toggle(p)} />)}</Wrap>
            </View>
          ) : null}
        </View>
      </ScrollView>
    </Sheet>
  );
}
