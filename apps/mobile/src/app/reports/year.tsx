import { useState } from "react";
import { useEngine } from "../../engine";
import { ReportScreen } from "../../features/progress/ReportScreen";
import { PickerRow, useActiveMonths, YearBody } from "../../features/progress/reports";
import { EmptyState } from "../../ui";

export default function YearReport() {
  const { years } = useActiveMonths();
  const [sel, setSel] = useState<number | null>(null);
  const units = useEngine("today.get", {}).data?.units.weight ?? "kg";
  const year = sel ?? years[0];
  return (
    <ReportScreen title="Year in review" testID="screen-year" backID="year-back">
      {!year ? <EmptyState title="No workouts logged yet" body="Log a workout and your year in review starts here." /> : <>
        <PickerRow tid="year-picker" items={years.map((y) => ({ key: String(y), label: String(y) }))} value={String(year)} onChange={(k) => setSel(Number(k))} />
        <YearBody year={year} units={units} />
      </>}
    </ReportScreen>
  );
}
