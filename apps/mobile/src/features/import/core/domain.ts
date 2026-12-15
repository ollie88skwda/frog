import { randomUUID } from "expo-crypto";

export const rirFromRpe = (rpe: number): number => Math.max(0, 10 - rpe);
export const newId = (): string => randomUUID();

export const KG_PER_LB = 0.45359237;
export const lbToKg = (lb: number) => lb * KG_PER_LB;
export const kgToLb = (kg: number) => kg / KG_PER_LB;
export const M_PER_MI = 1609.344;
export const miToM = (mi: number) => mi * M_PER_MI;
