"use no memo";
import { ShareNetwork } from "phosphor-react-native";
import { useState } from "react";
import { View } from "react-native";
import { useEngine } from "../../engine";
import { Button, Chip, Text } from "../../ui";
import { GROUNDS, ShareCardSvg, useShareImage, type Ground } from "../history/share";

/** All-time records card: preview, pick a ground, share as image (engine share.card{records}). */
export function RecordsShare() {
  const { data: card } = useEngine("share.card", { kind: "records" });
  const [ground, setGround] = useState<Ground>("day");
  const { ref, share, busy, error } = useShareImage();
  if (!card) return <Text tone="secondary">Building your card…</Text>;
  if (card.stats.length === 0) return <Text tone="secondary" testID="records-empty">No records yet. Log a few sets and they show up here.</Text>;
  return (
    <View style={{ gap: 12 }}>
      <View accessible accessibilityLabel={`Records card preview: ${card.title}`} style={{ alignItems: "center" }}>
        <ShareCardSvg card={card} ground={ground} width={260} />
      </View>
      <View pointerEvents="none" style={{ position: "absolute", left: -4000, top: 0 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <ShareCardSvg card={card} ground={ground} width={360} svgRef={ref} />
      </View>
      <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
        {GROUNDS.map((g) => <Chip key={g.value} label={g.label} selected={g.value === ground} onPress={() => setGround(g.value)} />)}
      </View>
      <Button testID="records-share" full kind="fern" loading={busy} label="Share as image" icon={<ShareNetwork size={20} />} onPress={() => void share("records")} />
      {error ? <Text variant="label" tone="danger" accessibilityRole="alert">{error}</Text> : null}
    </View>
  );
}
