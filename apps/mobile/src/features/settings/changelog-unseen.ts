import { CHANGELOG_LATEST } from "./changelog-latest";
import { PREF, usePref } from "./device-prefs";

/** True until the newest entry of What's new has been opened on this phone. */
export function useChangelogUnseen(): boolean {
  const [seen] = usePref(PREF.changelogLastSeen, "");
  return CHANGELOG_LATEST != null && seen < CHANGELOG_LATEST;
}
