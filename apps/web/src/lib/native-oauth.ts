// Social sign-in (Google, Apple web connection) on the native app. Clerk's
// stock buttons redirect the WKWebView to the provider and back to
// capacitor://localhost, which iOS cannot hand back to the app (and Google
// blocks OAuth in embedded webviews), so the sign-in hangs. Instead: ask Clerk
// for the provider URL, open it in the system browser sheet
// (SFSafariViewController via @capacitor/browser), let the provider return to
// the custom scheme com.olivernguyen.frog://oauth-callback, then finish the
// sign-in in the WebView with Clerk's rotating token nonce (the same flow as
// Clerk's Expo useSSO). The redirect URL is allow-listed in Clerk (DEV now,
// production before release).
import type { useClerk } from "@clerk/react";
import { isNative } from "./native";

export const OAUTH_REDIRECT = "com.olivernguyen.frog://oauth-callback";
export type OAuthProvider = "oauth_google" | "oauth_apple";
export type OAuthResult =
  | { ok: true }
  | { ok: false; cancelled?: boolean; message: string };

type Clerk = ReturnType<typeof useClerk>;

/** Pulls the nonce / error out of the callback URL (pure, unit-tested). */
export function parseCallback(url: string): {
  nonce: string | null;
  error: string | null;
} {
  const q = url.includes("?") ? url.slice(url.indexOf("?") + 1) : "";
  const p = new URLSearchParams(q.split("#")[0]);
  return {
    nonce: p.get("rotating_token_nonce"),
    error: p.get("error") ?? p.get("error_description"),
  };
}

export async function nativeOAuth(
  clerk: Clerk,
  strategy: OAuthProvider,
): Promise<OAuthResult> {
  if (!isNative()) return { ok: false, message: "Not available here." };
  const signIn = clerk.client?.signIn;
  if (!signIn) return { ok: false, message: "Sign-in is still loading." };
  const { Browser } = await import("@capacitor/browser");
  const { App } = await import("@capacitor/app");
  try {
    const created = await signIn.create({
      strategy,
      redirectUrl: OAUTH_REDIRECT,
      actionCompleteRedirectUrl: OAUTH_REDIRECT,
    } as never);
    const target =
      created.firstFactorVerification?.externalVerificationRedirectURL;
    if (!target)
      return { ok: false, message: "Couldn't start sign-in. Try again." };

    const callback = new Promise<string | null>((resolve) => {
      let done = false;
      const finish = (v: string | null) => {
        if (done) return;
        done = true;
        void urlSub.then((s) => s.remove());
        void closeSub.then((s) => s.remove());
        resolve(v);
      };
      const urlSub = App.addListener("appUrlOpen", (e) => {
        if (e.url.startsWith(OAUTH_REDIRECT)) {
          void Browser.close().catch(() => undefined);
          finish(e.url);
        }
      });
      // The user closed the sheet without finishing.
      const closeSub = Browser.addListener("browserFinished", () =>
        setTimeout(() => finish(null), 400),
      );
    });
    await Browser.open({
      url: target.toString(),
      presentationStyle: "popover",
    });
    const url = await callback;
    if (!url) return { ok: false, cancelled: true, message: "" };

    const { nonce, error } = parseCallback(url);
    if (error)
      return { ok: false, message: "Sign-in was declined. Try again." };
    const attempt = await signIn.reload({
      rotatingTokenNonce: nonce ?? undefined,
    } as never);
    let sessionId = attempt.createdSessionId;
    if (
      !sessionId &&
      attempt.firstFactorVerification?.status === "transferable" &&
      clerk.client
    ) {
      // First time with this Google/Apple account: create the Frog account.
      const up = await clerk.client.signUp.create({ transfer: true } as never);
      sessionId = up.createdSessionId;
    }
    if (!sessionId)
      return {
        ok: false,
        message: "Couldn't finish sign-in. Try again, or use email.",
      };
    await clerk.setActive({ session: sessionId });
    return { ok: true };
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
    // Structured diagnostic so the real cause is visible in Web Inspector.
    console.error("[frog] native-oauth failed", {
      code: "NATIVE_OAUTH_FAILED",
      provider: strategy,
      clerkCode: (e as { errors?: { code?: string }[] })?.errors?.[0]?.code,
      message: msg,
    });
    if (/cancel/i.test(msg)) return { ok: false, cancelled: true, message: "" };
    return {
      ok: false,
      message: "Couldn't sign you in. Try again, or use email.",
    };
  }
}

/**
 * Which native social buttons to show (pure, unit-tested). Only providers the
 * Clerk instance actually enables are offered: production has Google but no
 * Apple connection, so a bare `oauth_apple` button there only ever errors.
 * The native Apple sheet (`oauth_token_apple`) shows Apple regardless. While
 * Clerk's settings are unknown (not loaded yet), fall back to Google so the
 * primary option is never missing.
 */
export function nativeSocialProviders(
  enabled: readonly string[] | null,
  appleSheet: boolean,
): { apple: boolean; google: boolean } {
  if (!enabled) return { apple: appleSheet, google: true };
  return {
    apple: appleSheet || enabled.includes("oauth_apple"),
    google: enabled.includes("oauth_google"),
  };
}
