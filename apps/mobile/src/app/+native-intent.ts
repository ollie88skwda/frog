import { bootEngine } from "../boot/boot";
import { widgetPath } from "../native/intents/link";

/** Widget and Live Activity taps (`…://widget/…`) become app routes; every other link is left alone. */
export function redirectSystemPath({
  path,
}: {
  path: string;
  initial: boolean;
}): string {
  return widgetPath(
    path,
    () => bootEngine().engine.call("session.active", {})?.id ?? null,
  );
}
