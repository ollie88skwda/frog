"use no memo";
import { useState } from "react";
import { View } from "react-native";
import { useAuthState, useEngineInstance } from "../../boot";
import { type EngineError } from "../../engine";
import { Button, Dialog, Sheet, Text, TextField } from "../../ui";
import { errMsg } from "../plan/parts";
import { Block, Section } from "../settings/ui";
import { useVoice } from "../settings/voice";
import { useAccount } from "./clerk-safe";

export const DELETE_CONFIRM_WORD = "DELETE";

/** Sign out: engine wipes the local store (warns when unsynced changes exist), then Clerk ends the session. */
export function SignOutSection() {
  const engine = useEngineInstance();
  const { getJwt, clerkSignOut, email } = useAccount();
  const [warn, setWarn] = useState<number | null>(null);
  const [busy, setBusy] = useState<"out" | "sync" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function out(force: boolean) {
    setBusy("out"); setError(null);
    try {
      engine.call("auth.signOut", force ? { force: true } : {});
      setWarn(null);
      await clerkSignOut();
    } catch (e) {
      const x = e as EngineError;
      const n = Number((x.detail as { unpushedOps?: number } | undefined)?.unpushedOps ?? 0);
      if (x.code === "INVALID_ARGS" && n > 0) setWarn(n);
      else setError(errMsg(e));
    } finally { setBusy(null); }
  }
  async function syncNow() {
    setBusy("sync"); setError(null);
    try {
      const jwt = await getJwt();
      if (!jwt) throw new Error("Can't reach your account. Check your connection, then try again.");
      engine.call("sync.retryDead", {}); // rejected changes get one more try; what is refused again still counts
      const s = await engine.syncRun(jwt);
      const left = s.pendingOps + s.deadOps;
      if (left === 0) { setWarn(null); await out(false); return; }
      setWarn(left);
      setError("Some changes still haven't synced. Try again with a connection, or sign out anyway.");
    } catch (e) { setError(errMsg(e)); } finally { setBusy(null); }
  }
  return (
    <Section title="Sign out" hint={email ? `Signed in as ${email}.` : undefined} testID="settings-account">
      <Text variant="label" tone="secondary">Signing out removes your data from this phone. It's still in your account and comes back when you sign in.</Text>
      <Button testID="settings-sign-out" label="Sign out" kind="danger" loading={busy === "out"} disabled={!!busy} onPress={() => void out(false)} />
      {error && warn == null ? <Text tone="danger" accessibilityRole="alert" testID="signout-error">{error}</Text> : null}
      <Sheet visible={warn != null} onClose={() => setWarn(null)} title="Some changes haven't synced">
        <Text testID="signout-warning">{warn === 1 ? "1 change on this phone hasn't" : `${warn} changes on this phone haven't`} reached your account yet. Signing out now will lose {warn === 1 ? "it" : "them"}.</Text>
        {error ? <Text tone="danger" accessibilityRole="alert">{error}</Text> : null}
        <Button testID="signout-sync" label="Sync now, then sign out" kind="fern" full loading={busy === "sync"} disabled={!!busy} onPress={() => void syncNow()} />
        <Button testID="signout-force" label="Sign out and lose them" kind="danger" full loading={busy === "out"} disabled={!!busy} onPress={() => void out(true)} />
        <Button label="Cancel" kind="ghost" full disabled={!!busy} onPress={() => setWarn(null)} />
      </Sheet>
    </Section>
  );
}

/** Delete account: type-to-confirm, then engine account.delete (server erases data + Clerk user), then local wipe. */
export function DeleteAccountSection() {
  const engine = useEngineInstance();
  const { getJwt, clerkSignOut } = useAccount();
  const { setPhase } = useAuthState();
  const { t } = useVoice();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const armed = typed.trim().toUpperCase() === DELETE_CONFIRM_WORD;

  async function run() {
    setBusy(true); setError(null);
    try {
      const jwt = await getJwt().catch(() => null);
      await engine.callAsync("account.delete", (jwt ? { jwt } : {}) as never);
      setOpen(false);
      await clerkSignOut().catch(() => undefined); // the Clerk user is already gone; local state is cleared either way
      setPhase("signedOut");
    } catch (e) { setError(errMsg(e)); setBusy(false); }
  }
  return (
    <Section title="Delete account" testID="settings-delete">
      <Text variant="label" tone="secondary">{t("Permanently erases your account, workouts, measurements and photos. Export first if you want a copy. This can't be undone.", "Permanently erases your account, workouts, measurements and photos. Export first if you want a copy. The frog cannot get it back.")}</Text>
      <Button testID="settings-delete-account" label="Delete account" kind="danger" onPress={() => { setTyped(""); setError(null); setOpen(true); }} />
      <Sheet visible={open} onClose={() => !busy && setOpen(false)} title="Delete your account?">
        <Text>This erases everything Frog holds for you and removes your sign-in. It can't be undone. Type {DELETE_CONFIRM_WORD} to confirm.</Text>
        <TextField testID="delete-input" label={`Type ${DELETE_CONFIRM_WORD} to confirm`} value={typed} onChangeText={setTyped} autoCapitalize="characters" autoCorrect={false} placeholder={DELETE_CONFIRM_WORD} />
        {error ? <Text tone="danger" accessibilityRole="alert" testID="delete-error">{error}</Text> : null}
        <Button testID="delete-confirm" label={busy ? "Deleting…" : "Delete forever"} kind="danger" full loading={busy} disabled={!armed || busy} onPress={() => void run()} />
        <Button label="Cancel" kind="ghost" full disabled={busy} onPress={() => setOpen(false)} />
      </Sheet>
    </Section>
  );
}

/** Account mismatch (BootGate `mismatch`): the signed-in Clerk user differs from the owner of unsynced local data. */
export function AccountMismatch() {
  const engine = useEngineInstance();
  const { info, setPhase } = useAuthState();
  const { clerkSignOut } = useAccount();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const n = info?.unpushedOps ?? 0;

  async function discard() {
    setBusy(true); setError(null);
    try {
      if (!info?.sub) throw new Error("Missing account id. Sign out and back in.");
      engine.call("auth.signIn", { sub: info.sub }); // wipes the other account's local data and adopts this one
      setConfirm(false);
      setPhase("signedIn");
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  }
  async function leave() {
    setBusy(true); setError(null);
    try { await clerkSignOut(); } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  }
  return (
    <View testID="screen-mismatch" style={{ flex: 1, padding: 24, justifyContent: "center", gap: 16 }}>
      <Text variant="title" accessibilityRole="header">Different account</Text>
      <Text>This phone still has {n} unsynced change{n === 1 ? "" : "s"} from another Frog account. You're signed in as someone else, so Frog won't mix them.</Text>
      <Text tone="secondary">Sign out and sign back in as the original account to sync those changes, or discard them and use this account.</Text>
      {error ? <Text tone="danger" accessibilityRole="alert">{error}</Text> : null}
      <Button testID="mismatch-signout" label="Sign out and switch back" kind="fern" full loading={busy} onPress={() => void leave()} />
      <Button testID="mismatch-discard" label="Discard those changes" kind="danger" full disabled={busy} onPress={() => setConfirm(true)} />
      <Dialog visible={confirm} onClose={() => setConfirm(false)} title="Discard unsynced changes?" body={`${n} change${n === 1 ? "" : "s"} from the other account will be deleted from this phone and can't be recovered.`} confirm="Discard" danger onConfirm={() => void discard()} />
    </View>
  );
}
