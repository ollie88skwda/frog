export const INSIGHTS = {
  strength: "All lifts",
  volume: "Sets per muscle",
  effort: "Effort (RIR)",
  body: "Body weight and size",
  coach: "Coach suggestions",
  lab: "Findings",
} as const;
export type Insight = keyof typeof INSIGHTS;
export const isInsight = (s: unknown): s is Insight =>
  typeof s === "string" && Object.hasOwn(INSIGHTS, s);
