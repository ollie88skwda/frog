// Engine access for screens. EngineProvider is backed by createFakeEngine until WP5 swaps in the native bridge.
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { bootEngine } from "../boot/boot";
import { VIEW_TABLES, type ArgsOf, type Engine, type EngineError, type MethodName, type ResultOf, type SyncStatus } from "./types";

export * from "./types";

const Ctx = createContext<Engine | null>(null);

export function EngineProvider({ children, engine }: { children: ReactNode; engine?: Engine }) {
  // B2: synchronous boot from the local store (native engine; fake when EXPO_PUBLIC_FROG_FAKE=1). Never waits on Clerk.
  const e = useMemo(() => engine ?? bootEngine().engine, [engine]);
  return <Ctx.Provider value={e}>{children}</Ctx.Provider>;
}

export function useEngineInstance(): Engine {
  const e = useContext(Ctx);
  if (!e) throw new Error("useEngine outside EngineProvider");
  return e;
}

type SyncMethod = Exclude<MethodName, "media.put" | "media.putSessionPhoto" | "media.fetch" | "token.create" | "token.revoke" | "exercise.publish" | "account.delete">;

/** Mutation helper: engine.call with the typed method map. Writes emit onChange; views refetch themselves. */
export function useCall() {
  const e = useEngineInstance();
  return e.call.bind(e) as <K extends SyncMethod>(m: K, a: ArgsOf<K>) => ResultOf<K>;
}

/**
 * Read a view. Synchronous first value (no loading flash), refetches when a ChangeEvent
 * touches a table in VIEW_TABLES[method] (all changes if the method is not mapped),
 * coalesced to one refetch per frame.
 */
export function useEngine<K extends SyncMethod>(method: K, args: ArgsOf<K>): { data: ResultOf<K> | undefined; error: EngineError | null; refetch: () => void } {
  const e = useEngineInstance();
  const key = JSON.stringify(args);
  const run = () => {
    try {
      return { data: e.call(method, JSON.parse(key) as ArgsOf<K>), error: null as EngineError | null };
    } catch (err) {
      return { data: undefined, error: err as EngineError };
    }
  };
  const [state, setState] = useState(run);
  const frame = useRef<ReturnType<typeof requestAnimationFrame> | null>(null);
  const refetch = useRef(() => {});
  refetch.current = () => {
    frame.current ??= requestAnimationFrame(() => { frame.current = null; setState(run()); });
  };
  useEffect(() => { setState(run()); }, [key, method, e]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const watch = VIEW_TABLES[method];
    const off = e.subscribe((ev) => { if (!watch || ev.tables.includes("*") || ev.tables.some((t) => watch.includes(t))) refetch.current(); });
    return () => { off(); if (frame.current != null) cancelAnimationFrame(frame.current); frame.current = null; };
  }, [e, method]);
  return { ...state, refetch: () => setState(run()) };
}

export function useSyncStatus(): SyncStatus | null {
  const e = useEngineInstance();
  const [s, setS] = useState<SyncStatus | null>(() => { try { return e.call("sync.status", {}); } catch { return null; } });
  useEffect(() => e.subscribeSync(setS), [e]);
  return s;
}
