// Native "Sign in with Apple" (App Store 4.8; Google is offered). The Apple
// sheet returns an ID token that Clerk exchanges (strategy oauth_token_apple).
// Gated behind VITE_APPLE_CLIENT_ID (= the app bundle id) because Clerk needs
// the Apple Services ID + key configured on its Apple connection first; until
// then the flag is empty, this is off, and the Clerk web Apple button
// (dev shared credentials) is the only Apple path. See docs/APP-STORE.md.
import type { useClerk } from "@clerk/react";
import { isNative } from "./native";

export type AppleResult =
  | { ok: true }
  | { ok: false; cancelled?: boolean; message: string };

export function nativeAppleAvailable(): boolean {
  return isNative() && !!import.meta.env.VITE_APPLE_CLIENT_ID;
}

const hex = (b: Uint8Array) =>
  Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

async function sha256Hex(raw: string): Promise<string> {
  return hex(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw)),
    ),
  );
}

const isCancel = (e: unknown) =>
  /cancel|1001|dismiss/i.test(
    `${(e as { code?: unknown })?.code ?? ""} ${(e as Error)?.message ?? ""}`,
  );

export async function signInWithApple(
  clerk: ReturnType<typeof useClerk>,
): Promise<AppleResult> {
  if (!nativeAppleAvailable())
    return { ok: false, message: "Sign in with Apple isn't available yet." };
  try {
    const raw = hex(crypto.getRandomValues(new Uint8Array(16)));
    const { AppleSignIn, SignInScope } = await import(
      "@capawesome/capacitor-apple-sign-in"
    );
    const result = await AppleSignIn.signIn({
      scopes: [SignInScope.Email, SignInScope.FullName],
      nonce: await sha256Hex(raw),
    });
    if (!result.idToken)
      return { ok: false, message: "Sign-in did not finish. Try again." };
    const attempt = await clerk.client?.signIn.create({
      strategy: "oauth_token_apple",
      token: result.idToken,
    } as never);
    if (!attempt || attempt.status !== "complete" || !attempt.createdSessionId)
      return {
        ok: false,
        message: "Couldn't sign you in with Apple. Try again, or use email.",
      };
    await clerk.setActive({ session: attempt.createdSessionId });
    return { ok: true };
  } catch (e) {
    if (isCancel(e)) return { ok: false, cancelled: true, message: "" };
    return { ok: false, message: "Sign-in did not finish. Try again." };
  }
}
