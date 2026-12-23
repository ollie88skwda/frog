import { Redirect, useLocalSearchParams } from "expo-router";
import { InsightScreen } from "../../features/progress/InsightScreen";
import { isInsight } from "../../features/progress/insights";

export default function Route() {
  const { s } = useLocalSearchParams<{ s: string }>();
  if (s === "body") return <Redirect href="/measures" />;
  return <InsightScreen s={isInsight(s) && s !== "body" ? s : "strength"} />;
}
