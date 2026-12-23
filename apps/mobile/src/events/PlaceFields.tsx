import { StyleSheet, View } from 'react-native';

import { Chips } from '@/feed/Chips';
import { Field } from '@/ui/Field';
import { durationOptions, type DurationKey } from './form';

export type PlaceDraft = {
  title: string;
  note: string;
  kind: 'in_person' | 'online';
  place: string;
  link: string;
  duration: DurationKey;
};

type Props = {
  draft: PlaceDraft;
  /** The event's current length, so an unusual one still shows as a choice. */
  currentDuration?: number | null;
  onChange<K extends keyof PlaceDraft>(key: K, value: PlaceDraft[K]): void;
};

/** The details every gathering has, shared by the new and edit forms. */
export function PlaceFields({ draft, currentDuration = null, onChange }: Props) {
  return (
    <View style={styles.fields}>
      <Field label="Title" maxLength={120} onChangeText={(v) => onChange('title', v)} placeholder="Saturday brunch" value={draft.title} />
      <Chips
        label="Where"
        options={[
          { key: 'in_person', label: 'In person' },
          { key: 'online', label: 'Online' },
        ]}
        value={draft.kind}
        onChange={(v) => onChange('kind', v)}
      />
      {draft.kind === 'in_person' ? (
        <Field label="Place" maxLength={200} onChangeText={(v) => onChange('place', v)} placeholder="Café name or address" value={draft.place} />
      ) : (
        <Field
          label="Link"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          maxLength={500}
          onChangeText={(v) => onChange('link', v)}
          placeholder="https://"
          value={draft.link}
        />
      )}
      <Chips
        label="How long"
        options={durationOptions(currentDuration)}
        value={draft.duration}
        onChange={(v) => onChange('duration', v)}
      />
      <Field label="Note (optional)" maxLength={1000} multiline onChangeText={(v) => onChange('note', v)} placeholder="Anything to know?" value={draft.note} />
    </View>
  );
}

const styles = StyleSheet.create({ fields: { gap: 16 } });
