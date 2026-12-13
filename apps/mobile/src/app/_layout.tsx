import { ClerkProvider } from "@clerk/expo";
import { tokenCache } from "@clerk/expo/token-cache";
import { Stack } from "expo-router";

// Spike: dev Clerk only (pk_test). EXPO_PUBLIC_* values are inlined at build time.
const pk = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY ?? "";

export default function Root() {
  return (
    <ClerkProvider publishableKey={pk} tokenCache={tokenCache}>
      <Stack screenOptions={{ headerShown: false }} />
    </ClerkProvider>
  );
}
