import { CaretLeft, CaretRight } from "phosphor-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { useTheme } from "../../theme";
import { IconButton, Text } from "../../ui";
import { localDate } from "./defs";

const pad = (n: number) => String(n).padStart(2, "0");

/** Month grid; days in `marked` get a dot, days after today are disabled. */
export function DayPicker({ value, marked, onPick }: { value: string; marked: Set<string>; onPick: (d: string) => void }) {
  const { c } = useTheme();
  const [ym, setYm] = useState({ y: Number(value.slice(0, 4)), m: Number(value.slice(5, 7)) - 1 });
  const today = localDate();
  const first = new Date(ym.y, ym.m, 1).getDay();
  const count = new Date(ym.y, ym.m + 1, 0).getDate();
  const cells: (number | null)[] = [...Array(first).fill(null), ...Array.from({ length: count }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const shift = (n: number) => setYm((p) => { const d = new Date(p.y, p.m + n, 1); return { y: d.getFullYear(), m: d.getMonth() }; });
  const nextDisabled = `${ym.y}-${pad(ym.m + 1)}` >= today.slice(0, 7);
  const rows = Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <IconButton testID="measure-month-prev" icon={CaretLeft} label="Previous month" onPress={() => shift(-1)} />
        <Text variant="bodyStrong">{new Date(ym.y, ym.m, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" })}</Text>
        <IconButton testID="measure-month-next" icon={CaretRight} label="Next month" onPress={() => !nextDisabled && shift(1)} />
      </View>
      {rows.map((r, i) => (
        <View key={i} style={{ flexDirection: "row" }}>
          {r.map((d, j) => {
            if (d == null) return <View key={j} style={{ flex: 1, height: 44 }} />;
            const iso = `${ym.y}-${pad(ym.m + 1)}-${pad(d)}`;
            const off = iso > today;
            const sel = iso === value;
            return (
              <Pressable key={j} testID={`measure-day-${iso}`} accessibilityRole="button" accessibilityState={{ disabled: off, selected: sel }} accessibilityLabel={iso} disabled={off} onPress={() => onPick(iso)}
                style={{ flex: 1, height: 44, alignItems: "center", justifyContent: "center" }}>
                <View style={{ width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: sel ? c.text : "transparent" }}>
                  <Text variant="body" style={{ color: sel ? c.bg : c.text, opacity: off ? 0.3 : 1 }}>{d}</Text>
                  {marked.has(iso) ? <View style={{ position: "absolute", bottom: 3, width: 4, height: 4, borderRadius: 2, backgroundColor: sel ? c.bg : c.text2 }} /> : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}
