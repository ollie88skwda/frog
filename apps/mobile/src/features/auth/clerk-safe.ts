// Clerk hooks throw outside <ClerkProvider>, which FrogProviders skips when no publishable key is baked in
// (kit / fake / e2e builds). HAS_CLERK is a build-time constant, so the conditional hook call is stable per bundle.
import { useAuth, useClerk, useUser } from "@clerk/expo";

export const HAS_CLERK = !!process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY;

export type AccountInfo = { email: string; name: string; getJwt: () => Promise<string | null>; clerkSignOut: () => Promise<void> };

const NONE: AccountInfo = { email: "", name: "", getJwt: async () => null, clerkSignOut: async () => {} };

function useAccountReal(): AccountInfo {
  const { getToken } = useAuth();
  const { user } = useUser();
  const clerk = useClerk();
  const email = user?.primaryEmailAddress?.emailAddress ?? "";
  return {
    email,
    name: user?.fullName || user?.username || email.split("@")[0] || "You",
    getJwt: () => getToken({ template: "convex" }),
    clerkSignOut: () => clerk.signOut(),
  };
}
export const useAccount: () => AccountInfo = HAS_CLERK ? useAccountReal : () => NONE;
