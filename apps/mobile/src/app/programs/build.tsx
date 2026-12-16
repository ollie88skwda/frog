import { useLocalSearchParams } from "expo-router";
import { ProgramBuilderScreen } from "../../features/plan/ProgramBuilder";

export default function Route() {
  const { template, edit } = useLocalSearchParams<{ template?: string; edit?: string }>();
  return <ProgramBuilderScreen template={template} edit={edit === "1"} />;
}
