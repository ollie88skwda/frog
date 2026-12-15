import { useLocalSearchParams } from "expo-router";
import { ProgramDetailScreen } from "../../features/plan/Programs";

export default function Route() {
  const { key } = useLocalSearchParams<{ key: string }>();
  return <ProgramDetailScreen programKey={key} />;
}
