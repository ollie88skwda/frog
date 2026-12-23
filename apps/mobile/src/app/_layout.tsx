import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { initialWindowMetrics, SafeAreaProvider } from "react-native-safe-area-context";
import { BootGate, FrogProviders } from "../boot";
import { BootWait } from "../features/auth/BootWait";
import { AccountMismatch, SignedOutPlaceholder } from "../features/auth/SignedOutPlaceholder";
import { savedMode } from "../features/settings/device-prefs";
import { ThemeProvider, useAppFonts, useTheme } from "../theme";
import { ErrorBoundary, ToastHost, ToastProvider } from "../ui";

/** A link that opens the app on a workout still has the tabs under it, so Close has somewhere to go. */
export const unstable_settings = { initialRouteName: "(tabs)" };

SplashScreen.preventAutoHideAsync();
function Shell() {
  const { c, mode } = useTheme();
  return (
    <>
      <StatusBar style={mode === "night" ? "light" : "dark"} />
      {/* iOS shows a page opened over the workout as a card below the clock; its own provider gives it that card's insets.
          Each page shows its own messages: one drawn in the root view is behind the workout. The workout places its own. */}
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }}
        screenLayout={({ children, route }) => <SafeAreaProvider initialMetrics={initialWindowMetrics}>{children}{route.name === "session" ? null : <ToastHost />}</SafeAreaProvider>}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="session" options={{ presentation: "fullScreenModal", animation: "slide_from_bottom", gestureEnabled: false }} />
        <Stack.Screen name="settings" />
        {__DEV__ ? <Stack.Screen name="dev/kit" /> : null}
      </Stack>
    </>
  );
}

export default function Root() {
  const [loaded] = useAppFonts();
  useEffect(() => { if (loaded) SplashScreen.hideAsync(); }, [loaded]);
  if (!loaded) return null;
  return (
    <ErrorBoundary>
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider initial={savedMode()}>
          {/* B2: FrogProviders boots the engine synchronously; Clerk loads in parallel and never gates tabs when local data exists. */}
          <FrogProviders>
            <ToastProvider>
              <BootGate loading={<BootWait />} signedOut={<SignedOutPlaceholder />} mismatch={<AccountMismatch />}>
                <Shell />
              </BootGate>
            </ToastProvider>
          </FrogProviders>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
    </ErrorBoundary>
  );
}
