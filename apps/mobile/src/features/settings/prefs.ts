import { useCall, useEngine, type UserPrefs, type UserPrefsPatch } from "../../engine";

/** Defaults mirror packages/core/src/repo/prefs.ts (used while no user_prefs row exists). */
export const PREF_DEFAULTS = {
  weightUnit: "lb" as const, exerciseGrouping: "joint_action" as const, coachEnabled: true, showEvidenceLabels: true,
  includeWarmupsInStats: false, previousValuesScope: "any" as const, bodyDiagram: "neutral", coachRulesOff: [] as string[],
};
export type ResolvedPrefs = {
  weightUnit: "kg" | "lb"; distanceUnit: "km" | "mi"; measurementUnit: "cm" | "in"; exerciseGrouping: "joint_action" | "region";
  coachEnabled: boolean; showEvidenceLabels: boolean; includeWarmupsInStats: boolean; previousValuesScope: "any" | "routine";
  bodyDiagram: string; coachRulesOff: string[]; displayName: string | null; bio: string | null;
  goal: UserPrefs["goal"]; trainingStatus: UserPrefs["trainingStatus"];
};

export function resolvePrefs(p: UserPrefs | null | undefined): ResolvedPrefs {
  const weightUnit = p?.weightUnit ?? PREF_DEFAULTS.weightUnit;
  return {
    weightUnit,
    distanceUnit: p?.distanceUnit ?? (weightUnit === "kg" ? "km" : "mi"),
    measurementUnit: p?.measurementUnit ?? (weightUnit === "kg" ? "cm" : "in"),
    exerciseGrouping: p?.exerciseGrouping ?? PREF_DEFAULTS.exerciseGrouping,
    coachEnabled: p?.coachEnabled ?? PREF_DEFAULTS.coachEnabled,
    showEvidenceLabels: p?.showEvidenceLabels ?? PREF_DEFAULTS.showEvidenceLabels,
    includeWarmupsInStats: p?.includeWarmupsInStats ?? PREF_DEFAULTS.includeWarmupsInStats,
    previousValuesScope: p?.previousValuesScope ?? PREF_DEFAULTS.previousValuesScope,
    bodyDiagram: p?.bodyDiagram ?? PREF_DEFAULTS.bodyDiagram,
    coachRulesOff: p?.coachRulesOff ?? PREF_DEFAULTS.coachRulesOff,
    displayName: p?.displayName ?? null, bio: p?.bio ?? null, goal: p?.goal ?? null, trainingStatus: p?.trainingStatus ?? null,
  };
}

/** Resolved prefs plus an `update` that writes a patch (engine throws are surfaced to the caller). */
export function useUserPrefs() {
  const { data, error } = useEngine("prefs.get", {});
  const call = useCall();
  return { prefs: resolvePrefs(data), raw: data, error, update: (patch: UserPrefsPatch) => call("prefs.update", { patch }) };
}
