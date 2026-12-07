// Server-side Clerk user deletion for in-app account deletion (App Store
// 5.1.1(v)). Pure over an injectable fetch so it is unit-testable; the secret
// comes from the deployment env CLERK_SECRET_KEY (set on DEV only until
// production is approved) and never reaches a client.

export type ClerkDeleteResult =
  | { ok: true; alreadyGone: boolean }
  | {
      ok: false;
      code: "CLERK_NOT_CONFIGURED" | "CLERK_DELETE_FAILED";
      status?: number;
      detail?: string;
    };

export async function deleteClerkUser(
  userId: string,
  secretKey: string | undefined,
  fetchImpl: typeof fetch = fetch,
): Promise<ClerkDeleteResult> {
  if (!secretKey) return { ok: false, code: "CLERK_NOT_CONFIGURED" };
  if (!/^user_[A-Za-z0-9]+$/.test(userId)) {
    return {
      ok: false,
      code: "CLERK_DELETE_FAILED",
      detail: "not a Clerk user id",
    };
  }
  let res: Response;
  try {
    res = await fetchImpl(`https://api.clerk.com/v1/users/${userId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${secretKey}` },
    });
  } catch (e) {
    return {
      ok: false,
      code: "CLERK_DELETE_FAILED",
      detail: e instanceof Error ? e.message : "network",
    };
  }
  if (res.ok) return { ok: true, alreadyGone: false };
  // Already deleted (a retry after a partial failure) counts as done.
  if (res.status === 404) return { ok: true, alreadyGone: true };
  return {
    ok: false,
    code: "CLERK_DELETE_FAILED",
    status: res.status,
    detail: (await res.text()).slice(0, 200),
  };
}
