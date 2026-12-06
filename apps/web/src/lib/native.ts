// Thin, capability-guarded wrappers over Capacitor plugins. On the web (and in
// E2E) every function is a quiet no-op or falls back to the browser API, so
// screens call these without checking the platform. Plugins are imported
// lazily so the web bundle never pays for them.
import { Capacitor } from "@capacitor/core";

export const isNative = (): boolean => Capacitor.isNativePlatform();

const reduced = (): boolean =>
  typeof window !== "undefined" &&
  !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

type Impact = "light" | "medium" | "heavy";

/** A physical tap on a key action (logging a set). Native only. */
export async function nativeImpact(style: Impact = "medium"): Promise<void> {
  if (!isNative() || reduced()) return;
  try {
    const { Haptics, ImpactStyle } = await import("@capacitor/haptics");
    const map = {
      light: ImpactStyle.Light,
      medium: ImpactStyle.Medium,
      heavy: ImpactStyle.Heavy,
    };
    await Haptics.impact({ style: map[style] });
  } catch {
    /* haptics are an enhancement only */
  }
}

/** The system success pattern (workout finished, new record). Native only. */
export async function nativeSuccess(): Promise<void> {
  if (!isNative() || reduced()) return;
  try {
    const { Haptics, NotificationType } = await import("@capacitor/haptics");
    await Haptics.notification({ type: NotificationType.Success });
  } catch {
    /* haptics are an enhancement only */
  }
}

/** The tick for the set-entry controls (ruler steps, pad keys). */
export async function nativeSelection(): Promise<void> {
  if (!isNative() || reduced()) return;
  try {
    const { Haptics } = await import("@capacitor/haptics");
    await Haptics.selectionChanged();
  } catch {
    /* haptics are an enhancement only */
  }
}

/** Status bar text follows the in-app mode, not the OS: Night on a phone set
 * to light mode otherwise drew a dark clock on the dark page. Native only. */
export async function syncStatusBar(mode: "day" | "night"): Promise<void> {
  if (!isNative()) return;
  try {
    const { StatusBar, Style } = await import("@capacitor/status-bar");
    await StatusBar.setStyle({
      style: mode === "night" ? Style.Dark : Style.Light,
    });
  } catch {
    /* cosmetic only */
  }
}

function browserDownload(filename: string, mime: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** Exports: the native share sheet (Save to Files, AirDrop, Mail...) in the
 * app, a plain browser download on the web. A dismissed sheet is not an error. */
export async function saveOrShareFile(
  filename: string,
  mime: string,
  content: string,
): Promise<void> {
  if (!isNative()) return browserDownload(filename, mime, content);
  const { Filesystem, Directory, Encoding } = await import(
    "@capacitor/filesystem"
  );
  const { Share } = await import("@capacitor/share");
  const written = await Filesystem.writeFile({
    path: filename,
    data: content,
    directory: Directory.Cache,
    encoding: Encoding.UTF8,
  });
  try {
    await Share.share({ title: filename, files: [written.uri] });
  } catch (e) {
    if (!/cancel/i.test(String((e as Error)?.message ?? e))) throw e;
  }
}

// ── Rest reminder (local notification) ──────────────────────────────────────

const REST_NOTIF_ID = 4101;
const REST_PREF = "restReminderSec";

/** Seconds after a logged set to remind you the rest is over; 0 = off. */
export function getRestReminderSec(): number {
  const n = Number(localStorage.getItem(REST_PREF));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function setRestReminderSec(sec: number): void {
  localStorage.setItem(REST_PREF, String(sec));
}

/** Asks for notification permission (first use only); true when allowed. */
export async function ensureNotificationPermission(): Promise<boolean> {
  if (!isNative()) return false;
  try {
    const { LocalNotifications } = await import(
      "@capacitor/local-notifications"
    );
    const cur = await LocalNotifications.checkPermissions();
    if (cur.display === "granted") return true;
    if (cur.display === "denied") return false;
    return (
      (await LocalNotifications.requestPermissions()).display === "granted"
    );
  } catch {
    return false;
  }
}

export async function cancelRestReminder(): Promise<void> {
  if (!isNative()) return;
  try {
    const { LocalNotifications } = await import(
      "@capacitor/local-notifications"
    );
    await LocalNotifications.cancel({ notifications: [{ id: REST_NOTIF_ID }] });
  } catch {
    /* best effort */
  }
}

/** Replaces any pending reminder with one `getRestReminderSec()` from now. */
export async function scheduleRestReminder(appName: string): Promise<void> {
  const sec = getRestReminderSec();
  if (!isNative() || sec === 0) return;
  try {
    const { LocalNotifications } = await import(
      "@capacitor/local-notifications"
    );
    if ((await LocalNotifications.checkPermissions()).display !== "granted")
      return;
    await cancelRestReminder();
    await LocalNotifications.schedule({
      notifications: [
        {
          id: REST_NOTIF_ID,
          title: appName,
          body: "Rest is up. Next set.",
          schedule: { at: new Date(Date.now() + sec * 1000) },
        },
      ],
    });
  } catch {
    /* best effort */
  }
}
