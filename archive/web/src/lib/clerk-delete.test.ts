import { describe, expect, it, vi } from "vitest";
import { deleteClerkUser } from "../../../../convex/clerkDelete";

const res = (status: number, body = "") => new Response(body, { status });

describe("deleteClerkUser", () => {
  it("DELETEs the Clerk user with the bearer secret", async () => {
    const f = vi.fn().mockResolvedValue(res(200, "{}"));
    expect(await deleteClerkUser("user_abc123", "sk_test_x", f)).toEqual({
      ok: true,
      alreadyGone: false,
    });
    expect(f).toHaveBeenCalledWith(
      "https://api.clerk.com/v1/users/user_abc123",
      {
        method: "DELETE",
        headers: { Authorization: "Bearer sk_test_x" },
      },
    );
  });
  it("treats 404 as already deleted", async () => {
    const f = vi.fn().mockResolvedValue(res(404));
    expect(await deleteClerkUser("user_abc123", "sk", f)).toEqual({
      ok: true,
      alreadyGone: true,
    });
  });
  it("reports a missing secret, bad ids, API and network failures without calling out", async () => {
    const f = vi.fn();
    expect(await deleteClerkUser("user_abc", undefined, f)).toMatchObject({
      code: "CLERK_NOT_CONFIGURED",
    });
    expect(await deleteClerkUser("e2e-123/../x", "sk", f)).toMatchObject({
      code: "CLERK_DELETE_FAILED",
    });
    expect(f).not.toHaveBeenCalled();
    expect(
      await deleteClerkUser(
        "user_abc",
        "sk",
        vi.fn().mockResolvedValue(res(401, "bad key")),
      ),
    ).toMatchObject({ ok: false, status: 401 });
    expect(
      await deleteClerkUser(
        "user_abc",
        "sk",
        vi.fn().mockRejectedValue(new Error("offline")),
      ),
    ).toMatchObject({ ok: false, detail: "offline" });
  });
});
