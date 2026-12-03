// In-app account deletion (App Store 5.1.1(v)). The server action erases the
// user's Convex data and their Clerk user (convex/account.ts); afterwards the
// local session is cleared. Typed error text is shown as-is: it is already
// written for the user.
import { useCallback } from "react";
import { useSignOut } from "./auth";
import { convex } from "./convex";

export const DELETE_CONFIRM_WORD = "DELETE";

export async function deleteAccountOnServer(
  transport: Pick<typeof convex, "action">,
): Promise<void> {
  if (!transport.action)
    throw new Error("Account deletion is unavailable here.");
  await transport.action("account:deleteMyAccount", {});
}

export function useDeleteAccount(): () => Promise<void> {
  const signOut = useSignOut();
  return useCallback(async () => {
    await deleteAccountOnServer(convex);
    // The Clerk user is already gone, so signing out may complain; the local
    // state is cleared either way.
    await signOut().catch(() => undefined);
    window.location.assign("/auth");
  }, [signOut]);
}
