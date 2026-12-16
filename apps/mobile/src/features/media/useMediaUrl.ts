import { useEffect, useRef } from "react";
import { useEngine, useEngineInstance } from "../../engine";

/**
 * Local file URI for a stored photo path. `local:` paths (not uploaded yet) and cached server photos resolve
 * immediately; a server photo missing from the cache (another device) is downloaded once via `media.fetch`,
 * then the view refetches. Returns null while loading or when offline and uncached.
 */
export function useMediaUrl(path: string | null | undefined): string | null {
  const e = useEngineInstance();
  const p = path ?? "";
  const { data, refetch } = useEngine("media.url", { path: p });
  const tried = useRef<string>("");
  useEffect(() => {
    if (!p || data || p.startsWith("local:") || tried.current === p) return;
    tried.current = p;
    e.callAsync("media.fetch", { path: p }).then(() => refetch()).catch(() => { tried.current = ""; });
  }, [p, data, e]); // eslint-disable-line react-hooks/exhaustive-deps
  return data ?? null;
}
