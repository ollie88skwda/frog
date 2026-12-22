import { Select } from "@/components/ui/select";

/** A compact labelled choice for a chart's window: one control, so a section
 *  never stacks a second chip row under the page's tabs. */
export function Pick<T extends string>({
  options,
  value,
  onChange,
  labels,
  label,
  testId,
}: {
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
  labels: Record<T, string>;
  label: string;
  testId?: string;
}) {
  return (
    <Select.Root value={value} onValueChange={(v) => onChange(v as T)}>
      <Select.Trigger aria-label={label} data-testid={testId} />
      <Select.Content>
        {options.map((o) => (
          <Select.Item key={o} value={o}>
            {labels[o]}
          </Select.Item>
        ))}
      </Select.Content>
    </Select.Root>
  );
}
