import { useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import { useCall, type WeightUnit } from "../../engine";
import { Button, Sheet, Text, TextField, useToast } from "../../ui";
import { radius, useTheme } from "../../theme";
import { getWarmupMethod, useWarmupMethod } from "../settings/device-prefs";
import { fmtNum, kgToUnit, unitToKg } from "./units";
import { errMsg } from "./sheetParts";

type Ramp = { weightKg: number; reps: number }[];

export function WarmupSheet({ visible, startKg, unit, queued, onClose, onApply }: { visible: boolean; /** the weight now on the ruler */ startKg: number | null; unit: WeightUnit; queued: number; onClose: () => void; onApply: (sets: Ramp) => void }) {
  const { c } = useTheme();
  const call = useCall();
  const toast = useToast();
  const { isCustom } = useWarmupMethod();
  const [text, setText] = useState("");
  useEffect(() => { if (visible) setText(startKg != null ? String(kgToUnit(startKg, unit)) : ""); }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps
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
    <Sheet visible={visible} onClose={onClose} title="Warm-up sets" scroll
      footer={<Button testID="warmup-apply" kind="fern" full disabled={!ramp.length} label={ramp.length ? `Add ${ramp.length} warm-up ${ramp.length === 1 ? "set" : "sets"}` : "Add warm-up sets"} onPress={() => { onApply(ramp); onClose(); }} />}>
      <View testID="session-warmup" style={{ gap: 12 }}>
        <TextField testID="warmup-weight" label={`Working weight (${unit})`} value={text} onChangeText={setText} keyboardType="decimal-pad" />
        <View style={{ gap: 4 }}>
          {ramp.map((s, i) => (
            <View key={i} style={{ minHeight: 48, paddingHorizontal: 16, borderRadius: radius.md, backgroundColor: c.subtle, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <Text>{fmtNum(kgToUnit(s.weightKg, unit))} {unit} × {fmtNum(s.reps)}</Text>
              <Text variant="label" tone="secondary">{workKg ? `${Math.round((s.weightKg / workKg) * 100)}%` : ""}</Text>
            </View>
          ))}
          {!ramp.length ? <Text tone="secondary">{workKg == null ? "Enter a working weight." : "No warm-up needed for this weight."}</Text> : null}
        </View>
        {queued ? <Button testID="warmup-remove" kind="ghost" full label={`Remove ${queued} waiting warm-up ${queued === 1 ? "set" : "sets"}`} onPress={() => { onApply([]); onClose(); }} /> : null}
      </View>
    </Sheet>
  );
}
