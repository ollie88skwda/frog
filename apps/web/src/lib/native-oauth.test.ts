import { describe, expect, it } from "vitest";
import { nativeSocialProviders, parseCallback } from "./native-oauth";

describe("parseCallback", () => {
  it("reads the rotating token nonce", () => {
    expect(
      parseCallback(
        "com.olivernguyen.frog://oauth-callback?rotating_token_nonce=abc123",
      ),
    ).toEqual({ nonce: "abc123", error: null });
  });
  it("reads a provider error and tolerates no query", () => {
    expect(
      parseCallback(
        "com.olivernguyen.frog://oauth-callback?error=access_denied",
      ).error,
    ).toBe("access_denied");
    expect(parseCallback("com.olivernguyen.frog://oauth-callback")).toEqual({
      nonce: null,
      error: null,
    });
  });
});

describe("nativeSocialProviders", () => {
  it("hides Apple when the instance has no Apple connection (prod)", () => {
    expect(nativeSocialProviders(["oauth_google"], false)).toEqual({
      apple: false,
      google: true,
    });
  });
  it("shows Apple via the native sheet or an enabled connection", () => {
    expect(nativeSocialProviders(["oauth_google"], true).apple).toBe(true);
    expect(
      nativeSocialProviders(["oauth_google", "oauth_apple"], false),
    ).toEqual({ apple: true, google: true });
  });
  it("keeps Google while Clerk settings are unknown", () => {
    expect(nativeSocialProviders(null, false)).toEqual({
      apple: false,
      google: true,
    });
  });
});
