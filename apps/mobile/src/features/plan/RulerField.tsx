"use no memo";
// A number set on the logger's ruler; a tap on the value opens the number pad. Clearing the typed text leaves it empty.
import { useState } from "react";
import { View } from "react-native";
import { Text } from "../../ui";
import { stepOf } from "../logger/format";
import { Ruler } from "../logger/ruler";
import { NumField } from "./parts";

export function RulerField({
  label,
  field,
  unit = "kg",
  value,
  rest = 0,
  onChange,
  testID,
}: {
  label: string;
  field: "weight" | "reps" | "rir";
  unit?: "kg" | "lb";
  value: number | null /** where the tape sits while empty */;
  rest?: number;
  onChange: (v: number | null) => void;
  testID: string;
}) {
  const cfg = stepOf(field, unit);
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <View style={{ gap: 4 }}>
      <Text variant="label" tone="secondary">
        {label}
      </Text>
      <Ruler
        testID={testID}
        label={`${label} ruler`}
        value={value}
        rest={rest}
        min={0}
        max={cfg.max}
        step={cfg.step}
        pps={cfg.pps}
        labelEvery={cfg.labelEvery}
        plusAt={field === "rir" ? cfg.max : undefined}
        onChange={(v) => {
          setTyped(null);
          onChange(v);
        }}
        onPillPress={() =>
          setTyped(typed == null ? (value == null ? "" : String(value)) : null)
        }
      />
      {typed != null ? (
        <NumField
          testID={`${testID}-type`}
          label={`Type ${label.toLowerCase()}`}
          value={typed}
          keyboard={field === "reps" ? "number-pad" : "decimal-pad"}
          onChange={(t) => {
            setTyped(t);
            const n = Number(t.replace(",", "."));
            onChange(
              t.trim() === "" || !Number.isFinite(n) ? null : Math.max(0, n),
            );
          }}
        />
      ) : null}
    </View>
  );
}
