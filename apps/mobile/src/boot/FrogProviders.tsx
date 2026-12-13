import { ClerkProvider } from "@clerk/expo";
import { tokenCache } from "@clerk/expo/token-cache";
import type { ReactNode } from "react";
import { AuthStateProvider } from "./auth-state";
import { ClerkSync } from "./clerk-sync";
import { EngineProvider } from "./engine-context";

const pk = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY ?? "";

/**
 * Mount once at the root (WP5a's app/_layout.tsx): <FrogProviders><BootGate ...>{app}</BootGate></FrogProviders>.
 * EngineProvider boots synchronously on first render; ClerkProvider does not gate children
 * (verified: @clerk/expo 4.18.8 ClerkProvider renders children without waiting for isLoaded).
 */
export function FrogProviders({ children }: { children: ReactNode }) {
  return (
    <EngineProvider>
      <AuthStateProvider>
        <ClerkProvider publishableKey={pk} tokenCache={tokenCache}>
          <ClerkSync />
          {children}
        </ClerkProvider>
      </AuthStateProvider>
    </EngineProvider>
  );
}
