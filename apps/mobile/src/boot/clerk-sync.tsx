import { useAuth } from "@clerk/expo";
import { useEffect, useRef } from "react";
import { useEngineInstance } from "./engine-context";
import { useAuthState, type AuthPhase } from "./auth-state";

/**
 * Bridges Clerk to the engine without ever gating render:
 * - signed in (Clerk confirmed) -> auth.check/signIn(sub), then syncRun with a fresh getToken({template:"convex"}) per run.
 * - sync re-runs on foreground and every `intervalMs` while signed in.
 * Never persists the token; Rust verifies jwt.sub == sync_meta.userId (B1).
 */
export function ClerkSync({ intervalMs = 30_000 }: { intervalMs?: number }) {
  const { isLoaded, isSignedIn, userId, getToken } = useAuth();
  const engine = useEngineInstance();
  const { setPhase } = useAuthState();
  const running = useRef(false);

  useEffect(() => {
    if (!isLoaded) return;
    if (!isSignedIn || !userId) { setPhase("signedOut"); return; }
    let stop = false;
    const run = async () => {
      if (running.current || stop) return;
      running.current = true;
      try {
        const jwt = await getToken({ template: "convex" });
        if (!jwt) return;
        const sub = decodeSub(jwt) ?? userId;
        const chk = engine.call("auth.check", { sub });
        if (chk.mismatch) {
          if (chk.unpushedOps > 0) { setPhase("mismatch", { unpushedOps: chk.unpushedOps, sub }); return; }
          engine.call("auth.signIn", { sub }); // wipes + adopts the new owner
        } else if (chk.storedUserId == null) {
          engine.call("auth.signIn", { sub });
        }
        setPhase("signedIn");
        await engine.syncRun(jwt);
      } catch (e) {
        // transient (offline/network): local data stays usable; next tick retries. Not a sign-out.
        if ((e as { code?: string }).code === "USER_MISMATCH") setPhase("mismatch");
      } finally { running.current = false; }
    };
    run();
    const t = setInterval(run, intervalMs);
    return () => { stop = true; clearInterval(t); };
  }, [isLoaded, isSignedIn, userId, engine, getToken, setPhase, intervalMs]);
  return null;
}

/** Decode JWT payload `sub` (no verification; Rust and the server verify). */
export function decodeSub(jwt: string): string | null {
  try {
    const p = jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const json = typeof atob === "function" ? atob(p + "=".repeat((4 - (p.length % 4)) % 4)) : "";
    return (JSON.parse(json) as { sub?: string }).sub ?? null;
  } catch { return null; }
}
export type { AuthPhase };
