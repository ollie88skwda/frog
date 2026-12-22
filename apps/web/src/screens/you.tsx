import { Suspense } from "react";
import { useSearchParams } from "react-router";
import { lazyRoute } from "@/lib/lazy-route";

// You tab: one page (profile, consistency, links), with Settings behind it.
// Settings keeps its `?s=settings` address; `&g=` opens one of its groups.
const ProfileScreen = lazyRoute(() => import("@/screens/profile"));
const SettingsScreen = lazyRoute(() => import("@/screens/settings"));

export default function YouScreen() {
  const [params] = useSearchParams();
  return (
    <Suspense fallback={null}>
      {params.get("s") === "settings" ? <SettingsScreen /> : <ProfileScreen />}
    </Suspense>
  );
}
