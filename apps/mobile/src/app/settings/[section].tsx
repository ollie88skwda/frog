import { Redirect, useLocalSearchParams } from "expo-router";
import {
  isSettingsSection,
  SettingsSection,
} from "../../features/settings/SettingsScreen";

export default function Route() {
  const { section } = useLocalSearchParams<{ section: string }>();
  return isSettingsSection(section) ? (
    <SettingsSection section={section} />
  ) : (
    <Redirect href="/settings" />
  );
}
