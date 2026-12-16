import { useLocalSearchParams } from "expo-router";
import { MachineEditScreen } from "../../features/machines/MachinesScreen";

export default function Route() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <MachineEditScreen id={id} />;
}
