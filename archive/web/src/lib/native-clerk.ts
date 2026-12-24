// Clerk in the Capacitor WKWebView (origin capacitor://localhost). A production
// Clerk instance keeps the client in a cookie on clerk.<domain>, which WebKit
// treats as third-party and drops, so every call after signIn.create returns
// 401 "signed_out" (reproduced against prod FAPI, 2026-12-05). Native mode
// avoids cookies: requests carry `_is_native=1` plus an Authorization header
// holding the client JWT, which Clerk returns in the Authorization response
// header. Same contract as @clerk/expo's token cache; storage is localStorage.
import { isNative } from "./native";

const KEY = "frog.clerk.client-jwt";

type Hooks = {
  __internal_onBeforeRequest?: (r: {
    url?: URL;
    headers: Headers;
  }) => void | Promise<void>;
  __internal_onAfterResponse?: (
    r: unknown,
    res?: { headers?: Headers },
  ) => void | Promise<void>;
};

/** Install once, before ClerkProvider loads clerk-js. No-op outside the app. */
export function installNativeClerk(): boolean {
  if (!isNative()) return false;
  const w = window as unknown as Hooks;
  w.__internal_onBeforeRequest = (r) => {
    r.url?.searchParams.set("_is_native", "1");
    const jwt = localStorage.getItem(KEY);
    if (jwt) r.headers.set("authorization", jwt);
  };
  w.__internal_onAfterResponse = (_r, res) => {
    const jwt = res?.headers?.get("authorization");
    if (jwt) localStorage.setItem(KEY, jwt);
  };
  return true;
}
