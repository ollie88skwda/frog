// Ported from apps/web/src/lib/lessons.ts. Add a lesson by adding one entry; LessonId is derived.
export type Lesson = { title: string; body: string[]; citations?: string[] };

export const LESSONS = {
  rir: {
    title: "Reps left (RIR)",
    body: [
      "Reps you could still do. 0 = failure: max stimulus, most fatigue.",
      "1–2 reps left: similar gains, less fatigue.",
      "Beginner? Go near failure to learn what failure feels like. Intermediate+? Stay at 1–2.",
    ],
  },
  quality: {
    title: "Exercise quality",
    body: [
      "Best to Weak is how well an exercise trains its main muscle.",
      "A brighter name means a better pick. Tap a grade to filter.",
    ],
  },
  readiness: {
    title: "Readiness check-in",
    body: [
      "Stress: 1 is calm, 10 is maxed out.",
      "One rough night never changes your weekly volume. Frog only notes it.",
    ],
  },
} satisfies Record<string, Lesson>;

export type LessonId = keyof typeof LESSONS;
