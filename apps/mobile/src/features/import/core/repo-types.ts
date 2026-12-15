export type SetSide = "left" | "right";

/** Loose shape of a Frog JSON export; only the fields the importer reads. */
export type ExportBundle = {
  exercises: { id: string; name: string }[];
  sessions: { id: string; title?: string | null; startedAt: number; endedAt?: number | null; deletedAt?: number | null }[];
  sessionExercises: { id: string; sessionId: string; exerciseId: string; orderIndex: number; deletedAt?: number | null }[];
  setLogs: {
    sessionExerciseId: string; setNo: number; deletedAt?: number | null;
    weightKg?: number | null; reps?: number | null; rir?: number | null; rirMin?: number | null; rirMax?: number | null;
    rpe?: number | null; note?: string | null; setType: string; durationSec?: number | null; distanceM?: number | null; side?: string | null;
  }[];
};
