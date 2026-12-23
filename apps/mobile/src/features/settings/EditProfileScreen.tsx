"use no memo";
import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import type { Goal, TrainingStatus } from "../../engine";
import {
  Button,
  Chip,
  Page,
  Text,
  TextField,
  useToast,
  useUnsavedGuard,
} from "../../ui";
import { InfoNote } from "../lessons/InfoTip";
import { errMsg } from "../plan/parts";
import { useUserPrefs } from "./prefs";

export const GOALS: { value: Goal; label: string }[] = [
  { value: "build", label: "Build" },
  { value: "cut", label: "Cut" },
  { value: "bulk", label: "Bulk" },
  { value: "maintain", label: "Maintain" },
];
export const STATUSES: { value: TrainingStatus; label: string }[] = [
  { value: "new", label: "New" },
  { value: "intermediate", label: "Intermediate" },
  { value: "experienced", label: "Experienced" },
];

/** Name, bio, goal and experience. Nothing is saved until Save. */
export function EditProfileScreen() {
  const router = useRouter();
  const toast = useToast();
  const { prefs, update } = useUserPrefs();
  const [was] = useState(() => ({
    displayName: prefs.displayName ?? "",
    bio: prefs.bio ?? "",
    goal: prefs.goal ?? null,
    trainingStatus: prefs.trainingStatus ?? null,
  }));
  const [v, setV] = useState(was);
  const dirty = (Object.keys(was) as (keyof typeof was)[]).some(
    (k) => v[k] !== was[k],
  );
  const guard = useUnsavedGuard(dirty);
  const set = (p: Partial<typeof was>) => setV((old) => ({ ...old, ...p }));
  const leave = () =>
    router.canGoBack() ? router.back() : router.replace("/you");
  function save() {
    try {
      update({
        displayName: v.displayName.trim() || null,
        bio: v.bio.trim() || null,
        goal: v.goal,
        trainingStatus: v.trainingStatus,
      });
      guard.allow();
      leave();
    } catch (e) {
      toast(errMsg(e));
    }
  }
  return (
    <Page
      fallback="/you"
      title="Edit profile"
      testID="screen-profile"
      footer={<Button testID="profile-save" full label="Save" onPress={save} />}
    >
      <TextField
        testID="profile-name-input"
        label="Name"
        value={v.displayName}
        onChangeText={(displayName) => set({ displayName })}
        maxLength={60}
      />
      <TextField
        testID="profile-bio-input"
        label="Bio"
        placeholder="A line about your training"
        value={v.bio}
        onChangeText={(bio) => set({ bio })}
        multiline
        maxLength={200}
      />
      <View testID="goal-fields" style={{ gap: 12 }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            marginVertical: -12,
          }}
        >
          <Text variant="label" weight="semibold">
            Goal
          </Text>
          <InfoNote
            testID="goal-info"
            title="Goal"
            lines={[
              "Optional. Weight-rate notes only appear when your goal is cut or bulk.",
            ]}
          />
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {GOALS.map((g) => (
            <Chip
              key={g.value}
              label={g.label}
              selected={v.goal === g.value}
              onPress={() => set({ goal: v.goal === g.value ? null : g.value })}
            />
          ))}
        </View>
        <Text variant="label" weight="semibold">
          Training experience
        </Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {STATUSES.map((g) => (
            <Chip
              key={g.value}
              label={g.label}
              selected={v.trainingStatus === g.value}
              onPress={() =>
                set({
                  trainingStatus: v.trainingStatus === g.value ? null : g.value,
                })
              }
            />
          ))}
        </View>
      </View>
    </Page>
  );
}
