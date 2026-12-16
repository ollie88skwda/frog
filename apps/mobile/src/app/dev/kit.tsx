import { Redirect } from "expo-router";

// Dev-only primitives gallery. In Release `__DEV__` is false, Metro folds the branch away and the gallery is not bundled; the route redirects home.
export default function KitRoute() {
  if (!__DEV__) return <Redirect href="/" />;
  const { Kit } = require("../../features/dev/Kit") as typeof import("../../features/dev/Kit");
  return <Kit />;
}
