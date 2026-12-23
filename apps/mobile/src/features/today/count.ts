/** Workouts done. The engine's count includes the one still open, which is not a workout yet. */
export const doneCount = (t: {
  sessionCount: number;
  activeSession: object | null;
}) => Math.max(0, t.sessionCount - (t.activeSession ? 1 : 0));
