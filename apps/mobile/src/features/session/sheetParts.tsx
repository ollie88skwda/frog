// Shared bits for the session sheets (labels, wrapping rows, error text). Kit + theme tokens only.
import type { ReactNode } from "react";
import { View } from "react-native";
import type { EngineError } from "../../engine";
import { Text } from "../../ui";

export const errMsg = (e: unknown) => {
  const x = e as Partial<EngineError> | null;
  return x && typeof x.message === "string" ? `${x.message}${x.next ? ` ${x.next}` : ""}` : "Something went wrong. Try again.";
};
export const errCode = (e: unknown) => (e as Partial<EngineError> | null)?.code;

export const Label = ({ children }: { children: string }) => <Text variant="label" tone="secondary" style={{ marginTop: 4 }}>{children}</Text>;
export const Wrap = ({ children }: { children: ReactNode }) => <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{children}</View>;
