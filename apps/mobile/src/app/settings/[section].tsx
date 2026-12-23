import { Redirect, useLocalSearchParams } from "expo-router";
import {
  isSettingsSection,
  SettingsSection,
} from "../../features/settings/SettingsScreen";

export default function Route() {
  const { section } = useLocalSearchParams<{ section: string }>();
  // old link: notifications are part of Workout now
  if (section === "notifications")
    return <Redirect href={"/settings/workout" as never} />;
  return isSettingsSection(section) ? (
    <SettingsSection section={section} />
  ) : (
    <Redirect href="/settings" />
  );
}
