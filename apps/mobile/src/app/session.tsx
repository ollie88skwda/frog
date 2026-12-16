import { useLocalSearchParams } from "expo-router";
import { SessionScreen } from "../features/session/SessionScreen";

/** Full-screen logging session. `?id=<sessionId>`; features/session owns everything else. */
export default function SessionRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <SessionScreen id={String(id)} />;
}
