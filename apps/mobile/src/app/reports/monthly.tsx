import { useLocalSearchParams } from "expo-router";
import { ReportsScreen } from "../../features/progress/reports";

export default function MonthlyRoute() {
  const { month } = useLocalSearchParams<{ month?: string }>();
  return <ReportsScreen initial="month" month={month} />;
}
