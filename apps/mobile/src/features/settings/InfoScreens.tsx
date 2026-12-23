"use no memo";
import { CaretDown } from "phosphor-react-native";
import { plainWords } from "../words";
import * as Linking from "expo-linking";
import { useEffect, useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import { radius, useTheme, edge } from "../../theme";
import { Text, MenuRow, NavGroup, NavItem, Page } from "../../ui";
import { LEGAL, LEGAL_UPDATED, SUPPORT_EMAIL } from "../auth/legal-links";
import changelog from "./changelog-data.json";
import { PREF, getPref, setPref } from "./device-prefs";
import { EVIDENCE_RULES, EVIDENCE_TIER_LABELS, type EvidenceRule } from "./evidence-rules";
import { Block, } from "./ui";

// ── Changelog ───────────────────────────────────────────────────────────────
type Entry = { date: string; title: string | null; section: string; body: string; line: number };
const entries = changelog as Entry[];
const INLINE = /(\*\*[^*]+\*\*|~~[^~]+~~|`[^`]+`)/g;
function Inline({ text }: { text: string }) {
  return <>{text.split(INLINE).map((p, i) => {
    if (p.startsWith("**") && p.endsWith("**")) return <Text key={i} variant="label" weight="bold" tone="secondary">{p.slice(2, -2)}</Text>;
    if (p.startsWith("~~") && p.endsWith("~~")) return <Text key={i} variant="label" tone="disabled" style={{ textDecorationLine: "line-through" }}>{p.slice(2, -2)}</Text>;
    if (p.startsWith("`") && p.endsWith("`")) return <Text key={i} variant="label" tone="secondary" weight="medium">{p.slice(1, -1)}</Text>;
    return p;
  })}</>;
}
const dateFmt = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString(undefined, { timeZone: "UTC", year: "numeric", month: "short", day: "numeric" });

const product = entries.filter((e) => e.section === "Product");
const technical = entries.filter((e) => e.section !== "Product");

/** Date and title; tap for the text. */
function EntryCard({ e, fresh, testID }: { e: Entry; fresh?: boolean; testID?: string }) {
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen((v) => !v)}
      style={({ pressed }) => ({ minHeight: 56, padding: 16, gap: 8, borderRadius: radius.lg, borderWidth: edge, borderColor: c.border, backgroundColor: pressed ? c.hover : c.surface })}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="caption" tone={fresh ? "accent" : "secondary"} weight="medium">{dateFmt(e.date)}{fresh ? " · New" : ""}</Text>
          <Text variant="bodyStrong">{e.title ?? e.section}</Text>
        </View>
        <CaretDown size={20} color={c.text2} style={{ transform: [{ rotate: open ? "180deg" : "0deg" }] }} />
      </View>
      {open ? <Text variant="label" tone="secondary"><Inline text={e.body} /></Text> : null}
    </Pressable>
  );
}

export function ChangelogScreen() {
  const [cutoff] = useState(() => getPref(PREF.changelogLastSeen));
  const [shown, setShown] = useState(20);
  const [tech, setTech] = useState(false);
  useEffect(() => { if (entries[0]) setPref(PREF.changelogLastSeen, entries[0].date); }, []);
  const list = tech ? technical : product;
  return (
    <Page fallback="/you" title={tech ? "Technical notes" : "What's new"} testID="screen-changelog" onBack={tech ? () => { setTech(false); setShown(20); } : undefined}>
      {list.length === 0 ? <Text tone="secondary" style={{ textAlign: "center" }}>Nothing here yet.</Text> : (
        <View style={{ gap: 8 }} testID="changelog-all">
          {list.slice(0, shown).map((e, i) => <EntryCard key={e.line} e={e} fresh={cutoff != null && e.date > cutoff} testID={`changelog-entry-${i}`} />)}
        </View>
      )}
      {shown < list.length ? <MenuRow testID="changelog-more" label="Show older" onPress={() => setShown((n) => n + 20)} /> : null}
      {tech ? null : <NavGroup><NavItem testID="changelog-technical" title="Technical notes" onPress={() => { setTech(true); setShown(20); }} /></NavGroup>}
    </Page>
  );
}

// ── Rules and evidence ──────────────────────────────────────────────────────
export function RulesScreen() {
  const { c } = useTheme();
  const [open, setOpen] = useState<EvidenceRule | null>(null);
  return (
    <Page fallback="/you" title="How Frog decides" testID="screen-rules">
      <Text variant="label" tone="secondary">Every suggestion follows one of these rules. Tap one to see the evidence and sources.</Text>
      <View style={{ gap: 8 }} testID="rule-library">
        {EVIDENCE_RULES.map((r) => {
          const on = open?.id === r.id;
          return (
            <Pressable key={r.id} testID={`rule-${r.id}`} accessibilityRole="button" accessibilityState={{ expanded: on }} accessibilityLabel={`Rule ${r.id}, evidence tier ${r.tier}. ${plainWords(r.plain)}`} onPress={() => setOpen(on ? null : r)}
              style={({ pressed }) => ({ backgroundColor: pressed ? c.hover : c.surface, borderRadius: radius.lg, borderWidth: edge, borderColor: c.border, padding: 16, gap: 8, minHeight: 56 })}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <Text style={{ flex: 1 }}>{plainWords(r.plain)}</Text>
                <CaretDown size={20} color={c.text2} style={{ transform: [{ rotate: on ? "180deg" : "0deg" }] }} />
              </View>
              {on ? (
                <View style={{ gap: 8 }}>
                  <Text variant="label" weight="semibold">{EVIDENCE_TIER_LABELS[r.tier]}</Text>
                  <Text variant="caption" tone="secondary">Rule {r.id}, evidence level {r.tier}</Text>
                  <Text variant="label" tone="secondary">{plainWords(r.tierNote)}</Text>
                  {r.cites.map((x) => (
                    <Text key={x.pmid} variant="label" tone="accent" weight="semibold" accessibilityRole="link" style={{ minHeight: 44, textAlignVertical: "center" }} onPress={() => void Linking.openURL(`https://pubmed.ncbi.nlm.nih.gov/${x.pmid}/`)}>{x.label} (PubMed {x.pmid})</Text>
                  ))}
                  {r.cites.length === 0 ? <Text variant="caption" tone="secondary">No sources: a practical default.</Text> : null}
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </Page>
  );
}

// ── Privacy and support ─────────────────────────────────────────────────────
const P = ({ children }: { children: ReactNode }) => <Text tone="secondary">{children}</Text>;
const Mail = () => <Text tone="accent" weight="semibold">{SUPPORT_EMAIL}</Text>;
function Sec({ title, children }: { title: string; children: ReactNode }) {
  return <View style={{ gap: 4 }}><Text variant="bodyStrong" accessibilityRole="header">{title}</Text>{children}</View>;
}
function Legal({ title, testID, children, other }: { title: string; testID: string; children: ReactNode; other: { label: string; url: string } }) {
  return (
    <Page fallback="/you" title={title} testID={testID}>
      <Text variant="caption" tone="secondary">Updated {LEGAL_UPDATED}</Text>
      <View style={{ gap: 20 }}>{children}</View>
      <MenuRow testID={`${testID}-email`} label="Email support" onPress={() => void Linking.openURL(`mailto:${SUPPORT_EMAIL}`)} />
      <MenuRow label={`Open ${other.label} on the web`} onPress={() => void Linking.openURL(other.url)} />
      {testID === "screen-support" ? <MenuRow testID="report-github" label="Report on GitHub" sub="Public. Don't paste personal data." onPress={() => void Linking.openURL(`${LEGAL.issues}?title=${encodeURIComponent("Frog: ")}`)} /> : null}
    </Page>
  );
}

export function PrivacyScreen() {
  return (
    <Legal title="Privacy policy" testID="screen-privacy" other={{ label: "privacy policy", url: LEGAL.privacy }}>
      <Sec title="About"><P>Frog is a training lab notebook. This page says what it keeps, who handles it, and how to delete it. Questions: <Mail />.</P></Sec>
      <Sec title="What Frog stores"><P>The training you log (exercises, sets, reps, weights, effort, notes, workout photos you attach) and the conditions you choose to record (sleep, bodyweight, caffeine, stress and similar, plus any body measurements). Your account identifiers (name, email, and your sign-in method) are held by our sign-in provider. Frog reads no contacts, location, or health-app data.</P></Sec>
      <Sec title="How it is used"><P>Only to run the app for you: showing your history and computing the statistics and findings on your own data. We do not sell your data, show ads, or track you across other apps or sites. There is no third-party analytics or advertising code in the app.</P></Sec>
      <Sec title="Who handles it"><P>Convex stores your training data. Clerk handles sign-in (email, Google, or Sign in with Apple). Each acts as a processor for Frog and sees data only to provide that service.</P></Sec>
      <Sec title="Your controls"><P>Export everything any time from Settings, Export your data. Delete your account from Settings, Account: your training data, photos and sign-in record are erased and cannot be recovered. If you cannot open the app, email <Mail /> from the address on the account and we will delete it.</P></Sec>
      <Sec title="Notifications"><P>The iPhone app can show a local reminder when your rest between sets is over. It is off by default, runs on your phone, and sends nothing to a server.</P></Sec>
      <Sec title="Children and changes"><P>Frog is not directed at children under 13. If this policy changes materially the date above changes and the app shows the update.</P></Sec>
    </Legal>
  );
}

export function SupportScreen() {
  return (
    <Legal title="Support" testID="screen-support" other={{ label: "support", url: LEGAL.support }}>
      <Sec title="Contact"><P>Stuck or something looks wrong? Email <Mail /> with your phone model and iOS version and we will reply. Never send your password.</P></Sec>
      <Sec title="Sign-in trouble"><P>Use the same method you signed up with (email and password, Google, or Apple). Forgot your password? Use Forgot password on the sign-in screen: it sends a 6-digit code, check spam if it does not arrive.</P></Sec>
      <Sec title="My workouts are missing"><P>Frog saves on your phone first and syncs when you are online. Check you are signed in to the same account, then pull the app back to the front.</P></Sec>
      <Sec title="Rest reminders do not show"><P>In Settings, Workout, turn on Rest reminder, then allow notifications for Frog in iPhone Settings, Notifications.</P></Sec>
      <Sec title="Delete my account and data"><P>Open Frog, go to You, Settings, Account, tap Delete account, type DELETE and confirm. Or email <Mail /> from your account address.</P></Sec>
    </Legal>
  );
}
