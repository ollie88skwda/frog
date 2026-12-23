import { Redirect } from "expo-router";

/** Programs live in the Plan tab (Programs segment). */
export default function Route() {
  return <Redirect href="/plan?s=programs" />;
}
