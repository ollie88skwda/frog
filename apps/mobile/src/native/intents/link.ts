/**
 * Where a widget or Live Activity tap goes: the running workout, else Today.
 * The id in the link can be a workout that has since finished, so the engine's running one decides.
 */
export function widgetPath(url: string, activeId: () => string | null): string {
  if (!/^(?:[a-z][\w.+-]*:\/\/)?\/?widget(?:[/?#]|$)/i.test(url)) return url;
  try {
    const id = activeId();
    return id ? `/session?id=${encodeURIComponent(id)}` : "/";
  } catch {
    return "/";
  } // not signed in yet: the app opens on its first screen
}
