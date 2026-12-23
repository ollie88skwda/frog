"use no memo";
import * as Clipboard from "expo-clipboard";
import { useState } from "react";
import { View } from "react-native";
import { type ApiToken, useEngine, useEngineInstance } from "../../engine";
import { Button, confirmDestructive, Sheet, Text, TextField, useToast } from "../../ui";
import { useAccount } from "../auth/clerk-safe";
import { Block, Section } from "../settings/ui";
import { errMsg } from "../plan/parts";

const when = (ms: number | null) => (ms ? new Date(ms).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "never");

/** API tokens (read-only public API + MCP). Plaintext shown once. Online-only (engine callAsync). */
export function TokensSection() {
  const engine = useEngineInstance();
  const { getJwt } = useAccount();
  const toast = useToast();
  const { data, error: listError, refetch } = useEngine("token.list", {});
  const [name, setName] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<string | null>(null);

  async function online<T>(fn: (jwt: string | null) => Promise<T>): Promise<T | undefined> {
    setError(null);
    try { return await fn(await getJwt().catch(() => null)); } catch (e) { setError(errMsg(e)); return undefined; }
  }
  const create = async () => {
    setBusy("create");
    const r = await online((jwt) => engine.callAsync("token.create", { name: name.trim(), ...(jwt ? { jwt } : {}) } as never));
    setBusy(null);
    if (r) { setCreated(r.token); setName(""); refetch(); }
  };
  const revoke = async (t: ApiToken) => {
    setBusy(t.id);
    const r = await online((jwt) => engine.callAsync("token.revoke", { id: t.id, ...(jwt ? { jwt } : {}) } as never).then(() => true));
    setBusy(null);
    if (r) { refetch(); toast("Token revoked"); }
  };
  const live = (data ?? []).filter((t) => t.revokedAt == null);
  const revoked = (data ?? []).filter((t) => t.revokedAt != null);

  return (
    <Section title="For scripts and AI tools" hint="Read-only access to your data for scripts and AI tools (MCP). A token is shown once. Creating and revoking needs a connection." testID="settings-tokens">
      {listError ? <Text tone="danger" testID="tokens-error">Couldn't load tokens. {errMsg(listError)}</Text> : null}
      {data && live.length === 0 && !listError ? <Text tone="secondary" testID="tokens-empty">No tokens yet.</Text> : null}
      {live.map((t) => (
        <Block key={t.id} style={{ gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong" numberOfLines={1}>{t.name}</Text>
            <Text variant="caption" tone="secondary">Created {when(t.createdAt)} · last used {when(t.lastUsedAt)}</Text>
          </View>
          <Button testID={`token-revoke-${t.id}`} label="Revoke" kind="ghost" loading={busy === t.id} disabled={!!busy} onPress={() => confirmDestructive({ title: `Revoke ${t.name}?`, message: "Anything using this token stops working.", action: "Revoke token", onConfirm: () => void revoke(t) })} />
        </Block>
      ))}
      {revoked.length ? <Text variant="caption" tone="secondary">{revoked.length} revoked token{revoked.length === 1 ? "" : "s"} hidden.</Text> : null}
      <TextField testID="token-name" label="New token name" value={name} onChangeText={setName} placeholder="e.g. Claude desktop" maxLength={60} autoCapitalize="none" />
      <Button testID="token-create" label="Create token" kind="fern" loading={busy === "create"} disabled={name.trim().length === 0 || !!busy} onPress={() => void create()} />
      {error ? <Text tone="danger" accessibilityRole="alert" testID="token-error">{error}</Text> : null}
      <Sheet visible={created != null} onClose={() => setCreated(null)} title="Token created. Copy it now"
        footer={<Button testID="token-copy" label="Copy" kind="fern" full onPress={() => { if (created) void Clipboard.setStringAsync(created).then(() => toast("Copied")); }} />}>
        <Text tone="secondary">This is the only time you'll see it. Anyone with it can read your Frog data.</Text>
        <Block><Text selectable testID="token-value" style={{ fontVariant: ["tabular-nums"] }}>{created ?? ""}</Text></Block>
      </Sheet>
    </Section>
  );
}
