import { useLocalSearchParams } from "expo-router";
import { ExerciseEditorScreen } from "../../features/library/ExerciseEditor";

/** /exercises/edit            -> create; /exercises/edit?id=<id> -> edit; ?name=<x> prefills create. */
export default function Route() {
  const { id, name } = useLocalSearchParams<{ id?: string; name?: string }>();
  return <ExerciseEditorScreen id={id ?? null} presetName={name} />;
}
