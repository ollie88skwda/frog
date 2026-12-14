import { useLocalSearchParams } from "expo-router";
import { HistoryDetailScreen } from "../../features/history/HistoryDetailScreen";

export default function Route() {
  const { id, summary } = useLocalSearchParams<{ id: string; summary?: string }>();
  return <HistoryDetailScreen id={String(id)} summary={summary === "1"} />;
}
