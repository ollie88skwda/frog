import { useLocalSearchParams } from "expo-router";
import { RoutineEditScreen } from "../../features/plan/RoutineEdit";

export default function Route() {
  const { id, folder } = useLocalSearchParams<{
    id: string;
    folder?: string;
  }>();
  return <RoutineEditScreen id={id === "new" ? null : id} folder={folder} />;
}
