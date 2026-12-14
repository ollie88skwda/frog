import { isClerkAPIResponseError } from "@clerk/expo";

/** Plain-language message from a Clerk (or network) error. */
export function authError(e: unknown): string {
  if (isClerkAPIResponseError(e)) {
    const first = e.errors?.[0];
    if (first) return first.longMessage || first.message || "Sign-in failed.";
  }
  const m = (e as { message?: string } | null)?.message ?? "";
  if (/network|offline|internet|timed out/i.test(m)) return "No connection. Check your internet and try again.";
  return m || "Something went wrong. Try again.";
}
export const isCancel = (e: unknown) => /cancel/i.test((e as { code?: string; message?: string } | null)?.code ?? "") || /cancel/i.test((e as { message?: string } | null)?.message ?? "");
