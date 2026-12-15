import { useLocalSearchParams } from "expo-router";
import { ExerciseDetailScreen } from "../../features/library/ExerciseDetail";

export default function Route() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ExerciseDetailScreen id={id} />;
}
