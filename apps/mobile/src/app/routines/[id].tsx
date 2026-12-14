import { useLocalSearchParams } from "expo-router";
import { RoutineEditScreen } from "../../features/plan/RoutineEdit";

export default function Route() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <RoutineEditScreen id={id === "new" ? null : id} />;
}
