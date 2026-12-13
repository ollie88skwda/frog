// Spike screen: (a) Rust round-trip timing, (b) log-a-set via Rust SQLite to
// painted UI, (c) Clerk sign-in + a Convex call with the Clerk token.
import { FrogCore, type SetLog } from "../../modules/frog-core/src";
import { useAuth, useClerk, useSignIn } from "@clerk/expo";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";

const SE = "spike-se-1";
const uuid = () =>
  "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 3) | 8).toString(16);
  });
const pct = (a: number[], p: number) => {
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
};

function Btn(p: { id: string; label: string; onPress: () => void }) {
  return (
    <Pressable testID={p.id} accessibilityLabel={p.label} onPress={p.onPress}
      style={{ backgroundColor: "#211816", borderRadius: 12, minHeight: 48, justifyContent: "center", paddingHorizontal: 16, marginVertical: 4 }}>
      <Text style={{ color: "#fff", fontSize: 17, fontWeight: "600" }}>{p.label}</Text>
    </Pressable>
  );
}

export default function Spike() {
  const [out, setOut] = useState<string[]>([]);
  const [sets, setSets] = useState<SetLog[]>([]);
  const pressAt = useRef(0);
  const commitMs = useRef(0);
  const pending = useRef<{ call: number; rust: number; rows: number; outbox: number } | null>(null);
  // Runs synchronously after React commits the new set list to the native tree.
  useLayoutEffect(() => {
    if (pressAt.current) commitMs.current = performance.now() - pressAt.current;
  }, [sets]);
  const log = (s: string) => { console.log(`[spike] ${s}`); setOut((o) => [s, ...o].slice(0, 30)); };

  useEffect(() => { log(`core ${FrogCore.version()} db ${FrogCore.open("frog-spike.sqlite")}`); log(`widget plan ${FrogCore.writeWidgetPlan(JSON.stringify({ next: "Bench press 100 kg x 5" }))}`); }, []);

  const bench = () => {
    const N = 10000;
    let t = performance.now();
    for (let i = 0; i < N; i++) FrogCore.ping(i);
    const ping = ((performance.now() - t) * 1000) / N;
    t = performance.now();
    for (let i = 0; i < N; i++) FrogCore.e1rm(100, 8, 2);
    const e1 = ((performance.now() - t) * 1000) / N;
    log(`a) ping ${ping.toFixed(1)}µs/call, e1rm ${e1.toFixed(1)}µs/call (n=${N}); e1rm(100,8,2)=${FrogCore.e1rm(100, 8, 2)?.toFixed(3)}`);
  };

  const logOne = useCallback(() => {
    pressAt.current = performance.now();
    const t0 = performance.now();
    const r = FrogCore.logSet({ id: uuid(), sessionExerciseId: SE, setNo: sets.length + 1, weightKg: 100, reps: 5, rir: 2 });
    const call = performance.now() - t0;
    setSets(r.sets);
    pending.current = { call, rust: r.rustUs / 1000, rows: r.sets.length, outbox: r.pending };
    // Next frame boundary after the commit (the frame that shows the new row).
    requestAnimationFrame(() => {
      const frame = performance.now() - pressAt.current;
      const p = pending.current;
      log(`b) logSet js->rust->js ${call.toFixed(2)}ms (rust ${(r.rustUs / 1000).toFixed(2)}ms) press->commit ${commitMs.current.toFixed(1)}ms press->next frame ${frame.toFixed(1)}ms, rows ${p?.rows}, outbox ${p?.outbox}`);
    });
  }, [sets.length]);

  const logMany = () => {
    const calls: number[] = [];
    for (let i = 0; i < 200; i++) {
      const t0 = performance.now();
      FrogCore.logSet({ id: uuid(), sessionExerciseId: "bench-se", setNo: i + 1, weightKg: 80, reps: 8, rir: 1 });
      calls.push(performance.now() - t0);
    }
    log(`b) 200 logSet calls: p50 ${pct(calls, 50).toFixed(2)}ms p95 ${pct(calls, 95).toFixed(2)}ms max ${Math.max(...calls).toFixed(2)}ms`);
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 70 }} style={{ backgroundColor: "#f4f1ea" }}>
      <Text style={{ fontSize: 28, fontWeight: "700" }}>Frog spike</Text>
      <Btn id="bench" label="Bench Rust bridge" onPress={bench} />
      <Btn id="log-set" label="Log 100 kg × 5 @ 2" onPress={logOne} />
      <Btn id="log-many" label="Log 200 sets (bench)" onPress={logMany} />
      <Text testID="set-count" style={{ fontSize: 17, marginVertical: 6 }}>Sets: {sets.length}</Text>
      <ClerkSpike log={log} />
      {out.map((l, i) => <Text key={i} selectable style={{ fontSize: 13, fontFamily: "Menlo" }}>{l}</Text>)}
    </ScrollView>
  );
}

function ClerkSpike({ log }: { log: (s: string) => void }) {
  const { isSignedIn, getToken, signOut, userId, isLoaded } = useAuth();
  const clerk = useClerk() as unknown as { status?: string; loaded?: boolean; addListener?: unknown };
  useEffect(() => {
    // Surface the first console.error / unhandled rejection Clerk raises while loading.
    const orig = console.error;
    console.error = (...a: unknown[]) => { log(`c) console.error ${a.map((x) => (x instanceof Error ? `${x.name}: ${x.message}` : String(x))).join(" ").slice(0, 300)}`); orig(...a); };
    const g = globalThis as unknown as { ErrorUtils?: { getGlobalHandler(): (e: Error, f?: boolean) => void; setGlobalHandler(h: (e: Error, f?: boolean) => void): void } };
    const prev = g.ErrorUtils?.getGlobalHandler();
    g.ErrorUtils?.setGlobalHandler((e, f) => { log(`c) global ${e?.name}: ${e?.message}`.slice(0, 300)); prev?.(e, f); });
    return () => { console.error = orig; };
  }, []);
  const t0 = useRef(performance.now());
  useEffect(() => { log(`c) clerk isLoaded=${isLoaded} status=${clerk.status} at ${(performance.now() - t0.current).toFixed(0)}ms`); }, [isLoaded, clerk.status]);
  const { signIn } = useSignIn();
  useEffect(() => { log(`c) clerk signIn ready=${!!signIn} keys=${signIn ? Object.keys(signIn).slice(0, 8).join(",") : "-"}`); }, [!!signIn]);
  const [email, setEmail] = useState("frog.shots+clerk_test@example.com");
  const [code, setCode] = useState("");
  const convex = process.env.EXPO_PUBLIC_CONVEX_URL ?? "";

  const safe = (f: () => Promise<void>) => () => f().catch((e) => log(`c) ERROR ${e?.name ?? ""} ${e?.message ?? String(e)}`.slice(0, 300)));
  const send = safe(async () => {
    const t = performance.now();
    log("c) sendCode start");
    const c = await signIn.create({ identifier: email });
    log(`c) create ${(performance.now() - t).toFixed(0)}ms err=${JSON.stringify(c.error ?? null).slice(0, 200)}`);
    const r = await signIn.emailCode.sendCode();
    log(`c) sendCode ${(performance.now() - t).toFixed(0)}ms err=${JSON.stringify((r as { error?: unknown }).error ?? null).slice(0, 200)}`);
  });
  const verify = safe(async () => {
    const t = performance.now();
    const r = await signIn.emailCode.verifyCode({ code });
    log(`c) verifyCode ${(performance.now() - t).toFixed(0)}ms status=${signIn.status} err=${JSON.stringify((r as { error?: unknown }).error ?? null)}`);
    if (signIn.status === "complete") {
      await signIn.finalize();
      log(`c) finalized in ${(performance.now() - t).toFixed(0)}ms`);
    }
  });
  const callConvex = safe(async () => {
    const t0 = performance.now();
    const token = await getToken({ template: "convex" });
    const t1 = performance.now();
    const res = await fetch(`${convex}/api/query`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ path: "user:latestBodyweight", format: "json", args: {} }),
    });
    const body = await res.json();
    log(`c) getToken ${(t1 - t0).toFixed(0)}ms, convex user:latestBodyweight ${(performance.now() - t1).toFixed(0)}ms -> ${body.status}${body.errorMessage ? ` ${String(body.errorMessage).slice(0, 80)}` : ""}`);
  });

  return (
    <View style={{ marginTop: 12 }}>
      <Text testID="auth-state" style={{ fontSize: 17 }}>{isSignedIn ? `Signed in ${userId}` : "Signed out"}</Text>
      {!isSignedIn ? (
        <>
          <TextInput testID="email" value={email} onChangeText={setEmail} autoCapitalize="none" style={{ fontSize: 17, minHeight: 44, backgroundColor: "#fff", borderRadius: 8, paddingHorizontal: 12, marginVertical: 4 }} />
          <Btn id="send-code" label="Send code" onPress={send} />
          <TextInput testID="code" value={code} onChangeText={setCode} keyboardType="number-pad" placeholder="Code" style={{ fontSize: 17, minHeight: 44, backgroundColor: "#fff", borderRadius: 8, paddingHorizontal: 12, marginVertical: 4 }} />
          <Btn id="verify" label="Verify" onPress={verify} />
        </>
      ) : (
        <>
          <Btn id="call-convex" label="Call Convex with Clerk token" onPress={callConvex} />
          <Btn id="sign-out" label="Sign out" onPress={() => signOut()} />
        </>
      )}
    </View>
  );
}
