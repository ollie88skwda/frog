import { useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { useCall, type SessionBlockView, type SessionView, type WeightUnit } from "../../engine";
import { Button, Sheet, Text, TextField, useToast } from "../../ui";
import { radius, useTheme } from "../../theme";
import { getWarmupMethod, useWarmupMethod } from "../settings/device-prefs";
import { fmtNum, kgToUnit, unitToKg } from "./units";
import { errMsg } from "./sheetParts";

type Ramp = { weightKg: number; reps: number }[];

export function WarmupSheet({ visible, block, view, unit, onClose, onApply }: { visible: boolean; block: SessionBlockView; view: SessionView; unit: WeightUnit; onClose: () => void; onApply: (sets: Ramp) => void }) {
  const { c } = useTheme();
  const call = useCall();
  const toast = useToast();
  const { isCustom } = useWarmupMethod();
  void view;
  const startKg = block.prefill.weightKg ?? block.ghost[0]?.weightKg ?? block.planned[0]?.weightKg ?? block.snapshot.plannedLoadKg ?? null;
  const [text, setText] = useState("");
  useEffect(() => { if (visible) setText(startKg != null ? fmtNum(kgToUnit(startKg, unit)) : ""); }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps
  const n = parseFloat(text.replace(",", "."));
  const workKg = Number.isFinite(n) && n > 0 ? unitToKg(n, unit) : null;

  const ramp = useMemo<Ramp>(() => {
    if (workKg == null) return [];
    try {
      const args: Record<string, unknown> = { workingWeightKg: workKg, role: "first_heavy", equipment: null };
      if (isCustom) args.method = getWarmupMethod();
      return (call as unknown as (m: string, a: unknown) => Ramp)("warmup.plan", args) ?? [];
    } catch (e) { toast(errMsg(e)); return []; }
  }, [workKg, isCustom]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Sheet visible={visible} onClose={onClose} title="Warm-up sets">
      <View testID="session-warmup" style={{ gap: 12 }}>
        <TextField testID="warmup-weight" label={`Working weight (${unit})`} value={text} onChangeText={setText} keyboardType="decimal-pad" />
        <View style={{ gap: 4 }}>
          {ramp.map((s, i) => (
            <View key={i} style={{ minHeight: 48, paddingHorizontal: 14, borderRadius: radius.md, backgroundColor: c.subtle, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <Text>{fmtNum(kgToUnit(s.weightKg, unit))} {unit} × {fmtNum(s.reps)}</Text>
              <Text variant="label" tone="secondary">{workKg ? `${Math.round((s.weightKg / workKg) * 100)}%` : ""}</Text>
            </View>
          ))}
          {!ramp.length ? <Text tone="secondary">{workKg == null ? "Enter a working weight." : "No warm-up needed for this weight."}</Text> : null}
        </View>
        <Button testID="warmup-apply" kind="fern" full disabled={!ramp.length} label={`Add ${ramp.length} warm-up ${ramp.length === 1 ? "set" : "sets"}`} onPress={() => { onApply(ramp); onClose(); }} />
      </View>
    </Sheet>
  );
}
