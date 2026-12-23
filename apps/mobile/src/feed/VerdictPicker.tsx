import type { Verdict } from '@bubble/shared';

import { Chips } from './Chips';
import { VERDICTS } from './rules';

const JUST_SHARING = 'just_sharing';
const OPTIONS = [{ key: JUST_SHARING, label: 'Just sharing' }, ...VERDICTS.map(({ key, label }) => ({ key: key as string, label }))];

type Props = { value: Verdict | null; onChange(verdict: Verdict | null): void; disabled?: boolean };

/** "Just sharing" is the default and means no recommendation, so the post stays out of history. */
export function VerdictPicker({ value, onChange, disabled }: Props) {
  return (
    <Chips
      label="Recommendation"
      options={OPTIONS}
      value={value ?? JUST_SHARING}
      disabled={disabled}
      onChange={(key) => onChange(key === JUST_SHARING ? null : (key as Verdict))}
    />
  );
}
