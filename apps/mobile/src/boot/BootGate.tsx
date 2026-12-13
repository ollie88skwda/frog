import type { ReactNode } from "react";
import { useBoot } from "./engine-context";
import { useAuthState } from "./auth-state";

/**
 * B2 gate. Renders `children` (tabs) immediately when the local store has an owner and data,
 * regardless of Clerk. Routes to `signedOut` only when Clerk is online-confirmed signed out.
 * Props are plain nodes so WP5a/integrator control the screens:
 *   <BootGate signedOut={<AuthScreen/>} loading={<Splash/>} mismatch={<AccountMismatch/>}>{tabs}</BootGate>
 */
export function BootGate(p: { children: ReactNode; signedOut: ReactNode; loading?: ReactNode; mismatch?: ReactNode }) {
  const { info } = useBoot();
  const { phase } = useAuthState();
  if (phase === "mismatch") return <>{p.mismatch ?? p.signedOut}</>;
  if (phase === "signedOut") return <>{p.signedOut}</>;
  if (info.userId != null && info.hasLocalData) return <>{p.children}</>; // never waits on Clerk
  // First launch / after wipe: need Clerk to decide. Loading until it resolves; sign-in arrives via phase.
  if (phase === "signedIn") return <>{p.children}</>;
  return <>{p.loading ?? null}</>;
}
