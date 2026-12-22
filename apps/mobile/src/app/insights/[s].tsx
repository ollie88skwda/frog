import { useLocalSearchParams } from "expo-router";
import { InsightScreen } from "../../features/progress/InsightScreen";
import { isInsight } from "../../features/progress/insights";

export default function Route() {
  const { s } = useLocalSearchParams<{ s: string }>();
  return <InsightScreen s={isInsight(s) ? s : "strength"} />;
}
