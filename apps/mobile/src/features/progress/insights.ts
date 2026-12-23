export const INSIGHTS = {
  strength: "All exercises",
  volume: "Sets per muscle",
  effort: "RIR by exercise",
  body: "Body weight and size",
  coach: "Coach suggestions",
  lab: "Findings",
} as const;
export type Insight = keyof typeof INSIGHTS;
export const isInsight = (s: unknown): s is Insight =>
  typeof s === "string" && Object.hasOwn(INSIGHTS, s);
