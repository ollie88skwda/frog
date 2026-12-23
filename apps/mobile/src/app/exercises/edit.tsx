import { useLocalSearchParams } from "expo-router";
import { ExerciseEditorScreen } from "../../features/library/ExerciseEditor";

/** /exercises/edit -> create; ?id=<id> -> edit; ?name=<x> prefills create; ?returnTo=routine goes back with it. */
export default function Route() {
  const { id, name, returnTo } = useLocalSearchParams<{
    id?: string;
    name?: string;
    returnTo?: string;
  }>();
  return (
    <ExerciseEditorScreen
      id={id ?? null}
      presetName={name}
      returnTo={returnTo}
    />
  );
}
