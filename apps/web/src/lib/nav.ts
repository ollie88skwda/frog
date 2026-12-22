// The five top-level places and which one owns each route. The one source for
// the tab bar, the sidebar, the command menu and page transitions, so a page
// always lights the tab a user would look under (docs/DECISIONS.md 2026-12-22).

export const TABS = [
  { to: "/", label: "Today" },
  { to: "/plan", label: "Plan" },
  { to: "/history", label: "History" },
  { to: "/progress", label: "Progress" },
  { to: "/you", label: "You" },
] as const;

export type TabPath = (typeof TABS)[number]["to"];

const OWNER: Record<string, TabPath> = {
  "": "/",
  session: "/",
  plan: "/plan",
  routines: "/plan",
  programs: "/plan",
  trainer: "/plan",
  exercises: "/plan",
  history: "/history",
  calendar: "/history",
  import: "/history",
  progress: "/progress",
  stats: "/progress",
  measures: "/progress",
  you: "/you",
  changelog: "/you",
};

/** The tab that owns a path, or null for a page outside the app's sections. */
export function tabFor(pathname: string): TabPath | null {
  return OWNER[pathname.split("/")[1] ?? ""] ?? null;
}
