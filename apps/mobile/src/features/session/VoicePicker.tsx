import { MenuRow, NavGroup, Sheet } from "../../ui";

export function VoicePicker({ options, onPick, onClose }: { options: { id: string; name: string }[]; onPick: (id: string) => void; onClose: () => void }) {
  return (
    <Sheet visible={options.length > 0} onClose={onClose} title="Which exercise?" scroll>
      <NavGroup>{options.map((o, i) => <MenuRow key={o.id} testID={`voice-pick-${i}`} label={o.name} onPress={() => onPick(o.id)} />)}</NavGroup>
    </Sheet>
  );
}
