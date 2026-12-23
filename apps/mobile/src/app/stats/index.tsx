import { Redirect } from "expo-router";

/** Statistics is gone: each number moved to Progress, Sets per muscle, Reports, Calendar or Body weight. */
export default function StatsRedirect() {
  return <Redirect href="/progress" />;
}
