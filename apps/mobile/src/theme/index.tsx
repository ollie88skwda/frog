import { Geologica_400Regular, Geologica_500Medium, Geologica_600SemiBold, Geologica_700Bold } from "@expo-google-fonts/geologica";
import { useFonts } from "expo-font";
import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { useColorScheme } from "react-native";
import { day, night, type Palette } from "./colors";

export type Mode = "day" | "night" | "device";
export type Theme = { mode: "day" | "night"; setting: Mode; setSetting: (m: Mode) => void; c: Palette };

const Ctx = createContext<Theme>({ mode: "day", setting: "device", setSetting: () => {}, c: day });

export function ThemeProvider({ children, initial = "device" }: { children: ReactNode; initial?: Mode }) {
  const [setting, setSetting] = useState<Mode>(initial);
  const scheme = useColorScheme();
  const mode = setting === "device" ? (scheme === "dark" ? "night" : "day") : setting;
  const value = useMemo<Theme>(() => ({ mode, setting, setSetting, c: mode === "night" ? night : day }), [mode, setting]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useTheme = () => useContext(Ctx);

export function useAppFonts() {
  return useFonts({ Geologica_400Regular, Geologica_500Medium, Geologica_600SemiBold, Geologica_700Bold });
}

export * from "./colors";
export * from "./tokens";
