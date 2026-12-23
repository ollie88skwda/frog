import { CaretDown } from "phosphor-react-native";
import { useState } from "react";
import { useTheme } from "../../theme";
import { Button, MenuRow, NavGroup, Sheet } from "../../ui";

/** One button that shows the current choice and opens all of them: nothing hides in a sideways scroller. */
export function ChooseButton<T extends string>({
  title,
  options,
  value,
  onChange,
  testID,
}: {
  title: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  testID: string;
}) {
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  const label = options.find((o) => o.value === value)?.label ?? value;
  return (
    <>
      <Button
        testID={testID}
        kind="ghost"
        label={label}
        accessibilityLabel={`${title}: ${label}. Change`}
        icon={<CaretDown size={18} color={c.text} />}
        onPress={() => setOpen(true)}
      />
      <Sheet visible={open} onClose={() => setOpen(false)} title={title} scroll>
        <NavGroup>
          {options.map((o) => (
            <MenuRow
              key={o.value}
              testID={`${testID}-${o.value}`}
              label={o.label}
              selected={o.value === value}
              onPress={() => {
                onChange(o.value);
                setOpen(false);
              }}
            />
          ))}
        </NavGroup>
      </Sheet>
    </>
  );
}
