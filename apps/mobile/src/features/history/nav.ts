import type { useRouter } from "expo-router";
type Router = ReturnType<typeof useRouter>;
import type { Id } from "../../engine/types";

/** Single seam for opening the logging session (WP6 owns the route; change only here if it moves). */
export const openSession = (r: Router, id: Id) => r.push({ pathname: "/session", params: { id } });
export const openHistory = (r: Router, id: Id, summary = false) => r.push({ pathname: "/history/[id]", params: summary ? { id, summary: "1" } : { id } });
/** After finishing a session WP6 calls this: replaces the session modal with the saved workout + post-save summary. */
export const openSummary = (r: Router, id: Id) => r.replace({ pathname: "/history/[id]", params: { id, summary: "1" } });

/** iOS cannot present a screen or alert while a sheet is still closing. */
export const AFTER_SHEET_MS = 450;
