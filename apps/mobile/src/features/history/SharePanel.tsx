import { ShareNetwork } from "phosphor-react-native";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { useEngine, type Id } from "../../engine";
import { Button, Chip, Text } from "../../ui";
import { localCard } from "./localCard";
import { GROUNDS, ShareCardSvg, useShareImage, type Ground } from "./share";

/** `auto` opens the share sheet as soon as the card is drawn (the tap that showed this panel already asked to share). Share as image: previews the card (engine share.card), pick a ground, capture to PNG, open the iOS share sheet. */
export function SharePanel({ sessionId, filename, testID = "share-panel", auto }: { sessionId: Id; filename: string; testID?: string; auto?: boolean }) {
  const { data: engineCard } = useEngine("share.card", { kind: "session", id: sessionId });
  const { data: detail } = useEngine("history.detail", { sessionId });
  // The engine card is authoritative; if it comes back bare, build the same card from the saved workout.
  const card = engineCard && engineCard.stats.length > 0 ? engineCard : detail ? localCard(detail) : engineCard;
  const [ground, setGround] = useState<Ground>("day");
  const { ref, share, busy, error } = useShareImage();
  const sent = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs only when what it loads changes
  useEffect(() => {
    if (!auto || sent.current || !card) return;
    sent.current = true;
    const t = setTimeout(() => void share(filename), 300); // the card has to be on screen before it can be captured
    return () => clearTimeout(t);
  }, [auto, !!card]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!card) return <Text tone="secondary">Building your card…</Text>;
  return (
    <View style={{ gap: 12 }}>
      <View accessible accessibilityLabel={`Share card preview: ${card.title}`} style={{ alignItems: "center" }}>
        <ShareCardSvg card={card} ground={ground} width={260} />
      </View>
      {/* Off-screen full-size copy that gets captured, so the image is always 1080x1350. */}
      <View pointerEvents="none" style={{ position: "absolute", left: -4000, top: 0 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <ShareCardSvg card={card} ground={ground} width={360} svgRef={ref} />
      </View>
      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        {GROUNDS.map((g) => <Chip key={g.value} label={g.label} selected={g.value === ground} onPress={() => setGround(g.value)} />)}
      </View>
      <Button testID={testID} full kind={auto ? "ghost" : "fern"} loading={busy} label="Share as image" icon={<ShareNetwork size={20} />} onPress={() => void share(filename)} />
      {error ? <Text variant="label" tone="danger" accessibilityRole="alert">{error}</Text> : null}
    </View>
  );
}
