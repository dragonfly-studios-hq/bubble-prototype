import type { BubbleTheme, BubbleVibe } from '@bubble/shared';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { useNameSuggestions } from '@/bubbles/useNameSuggestions';
import { FILMS, nameFont, THEMES } from '@/looks/looks';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { useLines } from '@/ui/useLines';
import type { CoverChoice } from './bubble';

export const DESCRIPTION_MAX = 280;
export const NAME_MAX = 60;

const scroll = { contentContainerStyle: { gap: 18, paddingBottom: 24, paddingHorizontal: 20 }, keyboardDismissMode: 'on-drag', keyboardShouldPersistTaps: 'handled', showsVerticalScrollIndicator: false } as const;

type NameProps = { description: string; onDescription(text: string): void; name: string; onName(text: string): void };

/** Step 1: say what it is about, then take one of the names that come back, use those same words, or write one. */
export function DescribeStep({ description, onDescription, name, onName }: NameProps) {
  const lines = useLines();
  const { ideas, shuffle } = useNameSuggestions(description);
  const trimmed = description.trim();
  const usable = trimmed.length > 0 && trimmed.length <= NAME_MAX;
  const [own, setOwn] = useState('');
  const writing = own !== '' && name === own;
  const pick = (text: string) => {
    setOwn('');
    onName(text);
    Keyboard.dismiss();
  };

  return (
    <ScrollView {...scroll}>
      <View>
        <TextInput
          accessibilityLabel="Description"
          maxLength={DESCRIPTION_MAX}
          multiline
          onChangeText={onDescription}
          placeholder="Hiking friends who never skip a Saturday…"
          placeholderTextColor={colors.quiet}
          style={styles.description}
          value={description}
        />
        <Text style={styles.counter}>
          {description.length}/{DESCRIPTION_MAX}
        </Text>
      </View>

      <View style={styles.block}>
        <View style={styles.row}>
          <Text style={styles.label}>Name it</Text>
          {ideas.length > 0 ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Show other names" hitSlop={8} onPress={shuffle}>
              <Text style={styles.shuffle}>Shuffle</Text>
            </Pressable>
          ) : null}
        </View>
        {ideas.length === 0 && !usable ? <Text style={styles.quiet}>Names to pick from show up as you write. Or write your own below.</Text> : null}
        <View style={styles.chips}>
          {ideas.map((idea) => (
            <Chip key={idea} label={idea} on={name === idea} accessibilityLabel={`Name it ${idea}`} onPress={() => pick(idea)} />
          ))}
          {usable ? <Chip icon="text.quote" label="Use description as name" on={name === trimmed} onPress={() => pick(trimmed)} /> : null}
        </View>
        <View style={[styles.own, writing && lines.chosen]}>
          <TextInput
            accessibilityLabel="Write my own name"
            maxLength={NAME_MAX}
            onChangeText={(text) => {
              setOwn(text);
              onName(text);
            }}
            placeholder="Write my own"
            placeholderTextColor={colors.quiet}
            style={styles.ownInput}
            value={own}
          />
          <Icon name="pencil" size={18} color={colors.brand} />
        </View>
      </View>
    </ScrollView>
  );
}

function Chip({ label, on, onPress, icon, accessibilityLabel }: { label: string; on: boolean; onPress(): void; icon?: string; accessibilityLabel?: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} accessibilityState={{ selected: on }} onPress={onPress} style={({ pressed }) => [styles.chip, on && styles.chipOn, pressed && styles.dim]}>
      {icon ? <Icon name={icon} size={15} color={on ? colors.canvas : colors.ink} /> : null}
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

const VIBES: { key: BubbleVibe; label: string; line: string; color: string; icon: string }[] = [
  { key: 'chill', label: 'Chill', line: 'Friends hanging out. Easygoing, no rules, just good company.', color: '#b5ebe3', icon: 'sun.max.fill' },
  { key: 'society', label: 'Society', line: 'A club or a circle that likes a bit more order and occasion.', color: '#dccfff', icon: 'crown.fill' },
];

/** Step 2: the tone of the bubble, as two big candy cards. */
export function VibeStep({ vibe, onVibe }: { vibe: BubbleVibe; onVibe(vibe: BubbleVibe): void }) {
  return (
    <ScrollView {...scroll}>
      {VIBES.map((option) => {
        const on = vibe === option.key;
        return (
          <Pressable
            key={option.key}
            accessibilityRole="button"
            accessibilityLabel={option.label}
            accessibilityHint={option.line}
            accessibilityState={{ selected: on }}
            onPress={() => onVibe(option.key)}
            style={({ pressed }) => [styles.vibe, { backgroundColor: option.color }, on && styles.vibeOn, pressed && styles.dim]}>
            <View style={styles.vibeHead}>
              <Icon name={option.icon} size={30} color={colors.paperInk} />
              <View style={[styles.tick, on && styles.tickOn]}>{on ? <Icon name="checkmark" size={14} color="#ffffff" /> : null}</View>
            </View>
            <Text style={styles.vibeName}>{option.label}</Text>
            <Text style={styles.vibeLine}>{option.line}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

type CoverProps = { name: string; cover: CoverChoice; onCover(cover: CoverChoice): void; onPhoto(): void; note: string | null };

/** Step 3: the cover, shown as it will look. Six colors to start from, or a photo from the library. */
export function CoverStep({ name, cover, onCover, onPhoto, note }: CoverProps) {
  const theme = cover.kind === 'theme' ? THEMES.find((t) => t.key === cover.theme) ?? THEMES[0]! : null;
  return (
    <ScrollView {...scroll}>
      <View accessibilityLabel="Cover preview" style={styles.preview}>
        {cover.kind === 'photo' ? (
          <Image accessibilityLabel="Cover photo preview" contentFit="cover" source={{ uri: cover.file.uri }} style={StyleSheet.absoluteFill} />
        ) : (
          <>
            <LinearGradient colors={[theme!.a, theme!.b]} end={{ x: 1, y: 1 }} start={{ x: 0, y: 0 }} style={StyleSheet.absoluteFill} />
            <Image contentFit="cover" source={FILMS[0]} style={[StyleSheet.absoluteFill, styles.film]} />
          </>
        )}
        <LinearGradient colors={['#00000000', '#000000aa']} style={styles.shade} />
        <Text numberOfLines={2} style={[styles.previewName, nameFont('clean', 30)]}>
          {name}
        </Text>
      </View>

      <View style={styles.block}>
        <Text style={styles.label}>Pick a look</Text>
        <View style={styles.grid}>
          {THEMES.map((option) => {
            const on = cover.kind === 'theme' && cover.theme === option.key;
            return (
              <Pressable
                key={option.key}
                accessibilityRole="button"
                accessibilityLabel={`${option.label} cover`}
                accessibilityState={{ selected: on }}
                onPress={() => onCover({ kind: 'theme', theme: option.key satisfies BubbleTheme })}
                style={({ pressed }) => [styles.swatch, on && styles.swatchOn, pressed && styles.dim]}>
                <LinearGradient colors={[option.a, option.b]} end={{ x: 1, y: 1 }} start={{ x: 0, y: 0 }} style={StyleSheet.absoluteFill} />
                <Image contentFit="cover" source={FILMS[1]} style={[StyleSheet.absoluteFill, styles.film]} />
                {on ? (
                  <View style={styles.swatchTick}>
                    <Icon name="checkmark" size={13} color="#ffffff" />
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Add from photos" onPress={onPhoto} style={({ pressed }) => [styles.album, cover.kind === 'photo' && styles.albumOn, pressed && styles.dim]}>
          <Icon name="photo.on.rectangle" size={22} color={colors.ink} />
          <Text style={styles.albumText}>{cover.kind === 'photo' ? 'Choose a different photo' : 'Add from photos'}</Text>
        </Pressable>
        {note ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {note}
          </Text>
        ) : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  description: { backgroundColor: colors.wash, borderRadius: 20, color: colors.ink, fontSize: 18, lineHeight: 24, minHeight: 104, paddingBottom: 14, paddingHorizontal: 16, paddingTop: 14, textAlignVertical: 'top' },
  counter: { color: colors.quiet, fontSize: 13, marginTop: 6, textAlign: 'right' },
  block: { gap: 10 },
  row: { alignItems: 'baseline', flexDirection: 'row', justifyContent: 'space-between' },
  label: { color: colors.ink, fontSize: 20, fontWeight: '700', letterSpacing: -0.4 },
  shuffle: { color: colors.ink, fontSize: 15, fontWeight: '700' },
  quiet: { color: colors.quiet, fontSize: 15, lineHeight: 21 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { alignItems: 'center', backgroundColor: colors.wash, borderRadius: 22, flexDirection: 'row', gap: 6, justifyContent: 'center', minHeight: 44, paddingHorizontal: 16 },
  chipOn: { backgroundColor: colors.ink },
  chipText: { color: colors.ink, fontSize: 16, fontWeight: '700' },
  chipTextOn: { color: colors.canvas },
  dim: { opacity: 0.7 },
  own: { alignItems: 'center', backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 18, borderWidth: 2, flexDirection: 'row', justifyContent: 'space-between', minHeight: 54, paddingHorizontal: 16 },
  ownInput: { color: colors.ink, flex: 1, fontSize: 18, fontWeight: '700', minHeight: 50 },
  vibe: { borderColor: 'transparent', borderRadius: 30, borderWidth: 3, gap: 8, padding: 22, shadowColor: '#000', shadowOffset: { height: 6, width: 0 }, shadowOpacity: 0.1, shadowRadius: 14 },
  vibeOn: { borderColor: colors.paperInk },
  vibeHead: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  tick: { alignItems: 'center', borderColor: 'rgba(23,19,27,0.35)', borderRadius: 13, borderWidth: 2, height: 26, justifyContent: 'center', width: 26 },
  tickOn: { backgroundColor: colors.paperInk, borderColor: colors.paperInk },
  vibeName: { color: colors.paperInk, fontSize: 32, fontWeight: '800', letterSpacing: -1 },
  vibeLine: { color: colors.onPaper, fontSize: 17, lineHeight: 23 },
  preview: { aspectRatio: 16 / 10, borderRadius: 30, justifyContent: 'flex-end', overflow: 'hidden', padding: 18 },
  film: { opacity: 0.55 },
  shade: { bottom: 0, height: '60%', left: 0, position: 'absolute', right: 0 },
  previewName: { color: '#ffffff' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  swatch: { aspectRatio: 1, borderColor: 'transparent', borderRadius: 22, borderWidth: 3, flexBasis: '30.5%', flexGrow: 1, overflow: 'hidden' },
  swatchOn: { borderColor: colors.brand },
  swatchTick: { alignItems: 'center', backgroundColor: colors.paperInk, borderRadius: 11, height: 22, justifyContent: 'center', position: 'absolute', right: 8, top: 8, width: 22 },
  album: { alignItems: 'center', backgroundColor: colors.wash, borderColor: 'transparent', borderRadius: 22, borderWidth: 2, flexDirection: 'row', gap: 10, justifyContent: 'center', minHeight: 54 },
  albumOn: { borderColor: colors.brand },
  albumText: { color: colors.ink, fontSize: 17, fontWeight: '700' },
  error: { color: colors.danger, fontSize: 15 },
});
