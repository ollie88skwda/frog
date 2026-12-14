"use no memo";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { radius, useTheme } from "../../theme";
import { Card, Chip, Segmented, Text } from "../../ui";
import { CSV_FIELD_LABELS, type CsvField, type CsvMapping } from "./core/csv-formats";

const FIELDS: CsvField[] = ["date", "exercise", "weight", "reps", "rir", "rpe", "title", "note"];

/** "Match columns": each field shows its picked header; tap to choose from the file's columns. */
export function MappingPanel({ headers, mapping, unit, onChange, onUnit }: {
  headers: string[]; mapping: CsvMapping; unit: "kg" | "lb"; onChange: (m: CsvMapping) => void; onUnit: (u: "kg" | "lb") => void;
}) {
  const { c } = useTheme();
  const [open, setOpen] = useState<CsvField | null>(null);
  const label = (f: CsvField) => (mapping[f] == null ? "Not in file" : headers[mapping[f] as number] || `Column ${(mapping[f] as number) + 1}`);
  const pick = (f: CsvField, i: number | null) => {
    const next = { ...mapping };
    if (i == null) delete next[f]; else next[f] = i;
    onChange(next);
    setOpen(null);
  };
  return (
    <Card style={{ gap: 12 }}>
      <View testID="import-mapping" style={{ gap: 12 }}>
        <Text variant="heading">Match columns</Text>
        {FIELDS.map((f) => (
          <View key={f} style={{ gap: 6 }}>
            <Pressable accessibilityRole="button" accessibilityLabel={`${CSV_FIELD_LABELS[f]}: ${label(f)}`} onPress={() => setOpen(open === f ? null : f)}
              style={{ minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, paddingHorizontal: 12, borderRadius: radius.md, backgroundColor: c.hover }}>
              <Text variant="label" tone="secondary">{CSV_FIELD_LABELS[f]}</Text>
              <Text variant="label" numberOfLines={1} style={{ flexShrink: 1 }}>{label(f)}</Text>
            </Pressable>
            {open === f ? (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                <Chip label="Not in file" selected={mapping[f] == null} onPress={() => pick(f, null)} />
                {headers.map((h, i) => <Chip key={i} label={h || `Column ${i + 1}`} selected={mapping[f] === i} onPress={() => pick(f, i)} />)}
              </View>
            ) : null}
          </View>
        ))}
        <Text variant="label" tone="secondary">Weights are in</Text>
        <Segmented value={unit} onChange={onUnit} options={[{ value: "kg", label: "kg" }, { value: "lb", label: "lb" }]} />
      </View>
    </Card>
  );
}
