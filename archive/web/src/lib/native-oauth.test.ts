import { describe, expect, it } from "vitest";
import { parseCallback } from "./native-oauth";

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
