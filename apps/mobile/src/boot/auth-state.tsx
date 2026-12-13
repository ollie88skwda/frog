import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

/** unknown: Clerk not resolved yet (never blocks a booted user). signedOut: Clerk loaded online and says no session. */
export type AuthPhase = "unknown" | "signedIn" | "signedOut" | "mismatch";
type Ctx = { phase: AuthPhase; info: { unpushedOps?: number; sub?: string } | null; setPhase: (p: AuthPhase, info?: { unpushedOps?: number; sub?: string }) => void };
const C = createContext<Ctx | null>(null);

export function AuthStateProvider({ children }: { children: ReactNode }) {
  const [s, set] = useState<{ phase: AuthPhase; info: Ctx["info"] }>({ phase: "unknown", info: null });
  const setPhase = useCallback((phase: AuthPhase, info?: Ctx["info"]) => set((o) => (o.phase === phase && !info ? o : { phase, info: info ?? null })), []);
  const v = useMemo(() => ({ ...s, setPhase }), [s, setPhase]);
  return <C.Provider value={v}>{children}</C.Provider>;
}
export function useAuthState(): Ctx {
  const v = useContext(C);
  if (!v) throw new Error("useAuthState outside <FrogProviders>");
  return v;
}
