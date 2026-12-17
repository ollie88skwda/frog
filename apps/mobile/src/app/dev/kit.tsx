import { Redirect } from "expo-router";
import type { ComponentType } from "react";

// Dev-only primitives gallery. Metro folds `if (__DEV__)` to false in Release, so the require is dropped and the gallery is not bundled.
let Screen: ComponentType = () => <Redirect href="/" />;
if (__DEV__) {
  Screen = (require("../../features/dev/Kit") as typeof import("../../features/dev/Kit")).Kit;
}
export default Screen;
