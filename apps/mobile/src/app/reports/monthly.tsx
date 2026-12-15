import { useState } from "react";
import { useEngine } from "../../engine";
import { monthLabel } from "../../features/progress/format";
import { ReportScreen } from "../../features/progress/ReportScreen";
import { MonthlyBody, PickerRow, useActiveMonths } from "../../features/progress/reports";
import { EmptyState } from "../../ui";

export default function MonthlyReport() {
  const { months } = useActiveMonths();
  const [sel, setSel] = useState<string | null>(null);
  const units = useEngine("today.get", {}).data?.units.weight ?? "kg";
  const month = sel ?? months[0];
  return (
    <ReportScreen title="Monthly report" testID="screen-monthly" backID="monthly-back">
      {!month ? <EmptyState title="No completed months yet" body="Finish a workout and this month's report shows up here." /> : <>
        <PickerRow tid="monthly-picker" items={months.map((m) => ({ key: m, label: monthLabel(m) }))} value={month} onChange={setSel} />
        <MonthlyBody month={month} units={units} />
      </>}
    </ReportScreen>
  );
}
