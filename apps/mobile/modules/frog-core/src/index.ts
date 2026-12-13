import { requireNativeModule } from "expo-modules-core";

export type SetLog = {
  id: string;
  sessionExerciseId: string;
  setNo: number;
  setType: string;
  side: "left" | "right" | null;
  weightKg: number | null;
  reps: number | null;
  rir: number | null;
  completed: boolean;
  createdAt: number;
  updatedAt: number;
};
export type LogResult = {
  set: SetLog;
  sets: SetLog[];
  pending: number;
  rustUs: number;
  nativeUs: number;
};

type Native = {
  ping(x: number): number;
  version(): string;
  e1rm(w: number, reps: number, rir: number | null): number | null;
  open(name: string): string;
  logSet(input: Partial<SetLog>): LogResult;
  writeWidgetPlan(json: string): string;
  pendingCount(): number;
};

export const FrogCore = requireNativeModule<Native>("FrogCore");
