import { useLocalSearchParams } from "expo-router";
import { ProgramBuilderScreen } from "../../features/plan/ProgramBuilder";

export default function Route() {
  const { template } = useLocalSearchParams<{ template?: string }>();
  return <ProgramBuilderScreen template={template} />;
}
