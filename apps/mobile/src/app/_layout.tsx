import { ClerkProvider } from "@clerk/expo";
import { tokenCache } from "@clerk/expo/token-cache";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, type ReactNode } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { EngineProvider } from "../engine";
import { ThemeProvider, useAppFonts, useTheme } from "../theme";
import { ToastProvider } from "../ui";

SplashScreen.preventAutoHideAsync();
// EXPO_PUBLIC_* values are inlined at build time. Auth wiring is WP5/WP-auth; the provider stays so Clerk hooks work.
const pk = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY ?? "";

// No key (e.g. kit/dev builds without .env) renders without Clerk instead of throwing.
function Auth({ children }: { children: ReactNode }) {
  return pk ? <ClerkProvider publishableKey={pk} tokenCache={tokenCache}>{children}</ClerkProvider> : <>{children}</>;
}

function Shell() {
  const { c, mode } = useTheme();
  return (
    <>
      <StatusBar style={mode === "night" ? "light" : "dark"} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="session" options={{ presentation: "fullScreenModal", animation: "slide_from_bottom", gestureEnabled: false }} />
        <Stack.Screen name="dev/kit" />
      </Stack>
    </>
  );
}

export default function Root() {
  const [loaded] = useAppFonts();
  useEffect(() => { if (loaded) SplashScreen.hideAsync(); }, [loaded]);
  if (!loaded) return null;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider>
          <Auth>
            <EngineProvider>
              <ToastProvider>
                <Shell />
              </ToastProvider>
            </EngineProvider>
          </Auth>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
