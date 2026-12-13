import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { bootEngine, type BootResult } from "./boot";
import { VIEW_TABLES, type ArgsOf, type ChangeEvent, type Engine, type MethodName, type ResultOf, type SyncStatus, type ASYNC_METHODS } from "../engine/types";

const Ctx = createContext<BootResult | null>(null);

/** Boots the engine synchronously on first render (local SQLite only) and provides it. */
export function EngineProvider({ children }: { children: ReactNode }) {
  const [boot] = useState(bootEngine);
  return <Ctx.Provider value={boot}>{children}</Ctx.Provider>;
}

export function useBoot(): BootResult {
  const v = useContext(Ctx);
  if (!v) throw new Error("useBoot outside <EngineProvider>/<FrogProviders>");
  return v;
}
export const useEngineInstance = (): Engine => useBoot().engine;

type SyncMethod = Exclude<MethodName, (typeof ASYNC_METHODS)[number]>;

/** Reads a view model and refetches when ChangeEvent.tables intersects VIEW_TABLES[method]; one read per frame. */
export function useEngine<K extends SyncMethod>(method: K, args: ArgsOf<K>) {
  const engine = useEngineInstance();
  const key = JSON.stringify(args);
  const read = useCallback(() => engine.call(method, args), [engine, method, key]); // eslint-disable-line react-hooks/exhaustive-deps
  const [state, setState] = useState<{ value?: ResultOf<K>; error?: unknown }>(() => {
    try { return { value: read() }; } catch (error) { return { error }; }
  });
  const raf = useRef<number | null>(null);
  useEffect(() => {
    try { setState({ value: read() }); } catch (error) { setState({ error }); }
    const deps = VIEW_TABLES[method];
    const off = engine.subscribe((e: ChangeEvent) => {
      if (deps && !e.tables.includes("*") && !e.tables.some((t) => deps.includes(t))) return;
      if (raf.current != null) return;
      raf.current = requestAnimationFrame(() => {
        raf.current = null;
        try { setState({ value: read() }); } catch (error) { setState({ error }); }
      });
    });
    return () => { off(); if (raf.current != null) cancelAnimationFrame(raf.current); raf.current = null; };
  }, [engine, method, read]);
  return state;
}

export function useSyncStatus(): SyncStatus | null {
  const engine = useEngineInstance();
  const [s, setS] = useState<SyncStatus | null>(() => { try { return engine.call("sync.status", {}); } catch { return null; } });
  useEffect(() => engine.subscribeSync(setS), [engine]);
  return s;
}
