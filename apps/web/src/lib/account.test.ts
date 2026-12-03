import { describe, expect, it, vi } from "vitest";
import { deleteAccountOnServer } from "./account";

describe("deleteAccountOnServer", () => {
  it("calls the account:deleteMyAccount action", async () => {
    const action = vi.fn().mockResolvedValue({ deleted: true });
    await deleteAccountOnServer({ action } as never);
    expect(action).toHaveBeenCalledWith("account:deleteMyAccount", {});
  });
  it("surfaces a server failure and refuses when no action transport", async () => {
    const action = vi.fn().mockRejectedValue(new Error("boom"));
    await expect(deleteAccountOnServer({ action } as never)).rejects.toThrow(
      "boom",
    );
    await expect(deleteAccountOnServer({} as never)).rejects.toThrow(
      /unavailable/,
    );
  });
});
