// Kept export name so src/app/_layout.tsx and BootGate wiring stay unchanged: this is the real sign-in now.
// Without a Clerk key (kit / fake / e2e builds) ClerkProvider is absent, so show a plain notice instead of hooks that throw.
import { Screen, Text } from "../../ui";
import { HAS_CLERK } from "./clerk-safe";
import { SignInScreen } from "./SignInScreen";

export function SignedOutPlaceholder() {
  if (!HAS_CLERK) return <Screen title="Sign in to Frog"><Text tone="secondary" testID="screen-auth">Sign-in is not configured in this build.</Text></Screen>;
  return <SignInScreen />;
}
export { AccountMismatch } from "./AccountSections";
