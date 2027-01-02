// What the writer offers as you type: what the post looks like, and the next things it could become.
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { COVERS, type Flavor, type Kind } from './flavor';
import { FlavorPill } from './Line';
import { Pic } from './parts';
import type { Flair } from './store';

const HINT: Partial<Record<Kind, string>> = {
  moment: 'A moment to share',
  major: 'Big news. Everyone will want to see it',
  question: 'Looks like a question',
  poll: 'Let everyone pick',
  action: 'Tell them how it was',
  celebrate: 'Make it feel like a party',
  support: 'Friends can step up',
};

export type Suggestion = { key: string; icon: string; label: string; onPress(): void };

/** The label the post will wear, with a line on why, and a chip for each thing that could come next. */
export function Smart({ flavor, suggestions }: { flavor: Flavor; suggestions: Suggestion[] }) {
  const hint = HINT[flavor.kind];
  return (
    <View style={{ gap: 12 }}>
      <View style={s.labelRow}>
        <FlavorPill big flavor={flavor} />
        {hint ? <Text numberOfLines={1} style={s.hint}>{hint}</Text> : null}
      </View>
      {suggestions.length > 0 ? (
        <View style={s.chips}>
          {suggestions.map((one) => (
            <Pressable accessibilityRole="button" key={one.key} onPress={one.onPress} style={({ pressed }) => [s.chip, { backgroundColor: flavor.wash }, pressed && { opacity: 0.6 }]}>
              <Icon name={one.icon} size={16} color={flavor.ink} />
              <Text style={[s.chipText, { color: flavor.ink }]}>{one.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const MOST_OPTIONS = 6;
/** The choices for a poll. The post's own words are the question. */
export function PollBuilder({ options, onChange, onClose, ink, wash }: { options: string[]; onChange(next: string[]): void; onClose(): void; ink: string; wash: string }) {
  const set = (i: number, text: string) => onChange(options.map((o, at) => (at === i ? text : o)));
  return (
    <View style={[s.card, { backgroundColor: wash }]}>
      <View style={s.cardHead}>
        <Icon name="chart.bar.fill" size={20} color={ink} />
        <Text style={[s.cardTitle, { color: ink }]}>Poll choices</Text>
        <Pressable accessibilityLabel="Take the poll out" accessibilityRole="button" hitSlop={12} onPress={onClose}><Icon name="xmark" size={17} color={ink} /></Pressable>
      </View>
      {options.map((text, i) => (
        <View key={i} style={s.option}>
          <TextInput accessibilityLabel={`Choice ${i + 1}`} maxLength={60} onChangeText={(next) => set(i, next)} placeholder={`Choice ${i + 1}`} placeholderTextColor={colors.onPaper} returnKeyType="next" style={s.optionInput} value={text} />
          {options.length > 2 ? <Pressable accessibilityLabel={`Take out choice ${i + 1}`} accessibilityRole="button" hitSlop={10} onPress={() => onChange(options.filter((_, at) => at !== i))}><Icon name="minus.circle.fill" size={22} color={ink} /></Pressable> : null}
        </View>
      ))}
      {options.length < MOST_OPTIONS ? (
        <Pressable accessibilityRole="button" onPress={() => onChange([...options, ''])} style={s.add}><Icon name="plus.circle.fill" size={20} color={ink} /><Text style={[s.chipText, { color: ink }]}>Add a choice</Text></Pressable>
      ) : null}
    </View>
  );
}

/** For a celebration: stickers that fit the occasion, and covers to put behind the words. */
export function Stickers({ flavor, flair, onChange }: { flavor: Flavor; flair: Flair | null; onChange(next: Flair | null): void }) {
  const set = (change: Flair) => {
    const next = { ...flair, ...change };
    // A choice tapped a second time is taken back.
    for (const key of Object.keys(change) as (keyof Flair)[]) if (flair?.[key] === change[key]) delete next[key];
    onChange(Object.keys(next).length === 0 ? null : next);
  };
  return (
    <View style={{ gap: 12 }}>
      <Text style={s.label}>Pick a sticker</Text>
      <View style={s.chips}>
        {(flavor.stickers ?? []).map((sticker) => (
          <Pressable accessibilityLabel={`Sticker ${sticker}`} accessibilityRole="button" accessibilityState={{ selected: flair?.sticker === sticker }} key={sticker} onPress={() => set({ sticker })} style={[s.sticker, flair?.sticker === sticker && { backgroundColor: flavor.wash, borderColor: flavor.ink }]}>
            <Text style={{ fontSize: 30 }}>{sticker}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={s.label}>Pick a cover</Text>
      <View style={s.chips}>
        {Object.entries(COVERS).map(([name, cover]) => (
          <Pressable accessibilityLabel={`${cover.label} cover`} accessibilityRole="button" accessibilityState={{ selected: flair?.cover === name }} key={name} onPress={() => set({ cover: name })} style={[s.swatch, { backgroundColor: cover.wash }, flair?.cover === name && { borderColor: cover.ink }]}>
            <Text style={{ fontSize: 22 }}>{cover.emoji}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export type Art = { mediaId: string; path: string; title: string; subtitle: string };
/** Real cover art found for what they wrote, offered once and only added if tapped. */
export function CoverOffer({ art, chosen, media, onPick, onSkip, ink, wash }: { art: Art[]; chosen: string | null; media: string; onPick(id: string | null): void; onSkip(): void; ink: string; wash: string }) {
  const shown = art.slice(0, 3);
  return (
    <View style={[s.card, { backgroundColor: wash }]}>
      <View style={s.cardHead}>
        <Icon name="photo.artframe" size={20} color={ink} />
        <Text style={[s.cardTitle, { color: ink }]}>{media === 'music' ? 'Add the album art?' : 'Add the cover?'}</Text>
        <Pressable accessibilityLabel="No thanks" accessibilityRole="button" hitSlop={12} onPress={onSkip}><Icon name="xmark" size={17} color={ink} /></Pressable>
      </View>
      <View style={s.art}>
        {shown.map((one) => (
          <Pressable accessibilityLabel={`${one.title}${one.subtitle ? `, ${one.subtitle}` : ''}`} accessibilityRole="button" accessibilityState={{ selected: chosen === one.mediaId }} key={one.mediaId} onPress={() => onPick(chosen === one.mediaId ? null : one.mediaId)} style={{ flex: 1, gap: 6, maxWidth: 120 }}>
            <View style={[s.cover, chosen === one.mediaId && { borderColor: ink }]}>
              <Pic id={one.path} style={{ aspectRatio: 1, borderRadius: 10, width: '100%' }} />
              {chosen === one.mediaId ? <View style={[s.tick, { backgroundColor: ink }]}><Icon name="checkmark" size={12} color="#ffffff" /></View> : null}
            </View>
            <Text numberOfLines={1} style={[s.chipText, { color: colors.paperInk, fontSize: 13 }]}>{one.title}</Text>
            {one.subtitle ? <Text numberOfLines={1} style={{ color: colors.onPaper, fontSize: 12 }}>{one.subtitle}</Text> : null}
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  labelRow: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  hint: { color: colors.quiet, flexShrink: 1, fontSize: 14 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { alignItems: 'center', borderRadius: 20, flexDirection: 'row', gap: 7, height: 40, paddingHorizontal: 14 },
  chipText: { fontSize: 15, fontWeight: '700' },
  card: { borderRadius: 24, gap: 12, padding: 16 },
  cardHead: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  cardTitle: { flex: 1, fontSize: 17, fontWeight: '800' },
  option: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  optionInput: { backgroundColor: 'rgba(255,255,255,0.7)', borderRadius: 14, color: colors.paperInk, flex: 1, fontSize: 17, fontWeight: '600', height: 46, paddingHorizontal: 14 },
  add: { alignItems: 'center', alignSelf: 'flex-start', flexDirection: 'row', gap: 7, paddingVertical: 4 },
  label: { color: colors.quiet, fontSize: 14, fontWeight: '600' },
  sticker: { alignItems: 'center', borderColor: 'transparent', borderRadius: 18, borderWidth: 2, height: 56, justifyContent: 'center', width: 56 },
  swatch: { alignItems: 'center', borderColor: 'transparent', borderRadius: 16, borderWidth: 2, height: 48, justifyContent: 'center', width: 48 },
  art: { flexDirection: 'row', gap: 10 },
  cover: { borderColor: 'transparent', borderRadius: 13, borderWidth: 3, overflow: 'hidden' },
  tick: { alignItems: 'center', borderRadius: 10, bottom: 6, height: 20, justifyContent: 'center', position: 'absolute', right: 6, width: 20 },
});
