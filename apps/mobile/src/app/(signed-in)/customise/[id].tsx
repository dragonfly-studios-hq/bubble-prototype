import type { Bubble, BubbleLook } from '@bubble/shared';
import { randomUUID } from 'expo-crypto';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAccount } from '@/account/AccountProvider';
import { BubbleBarPreview } from '@/bubbles/BubbleBar';
import { api } from '@/lib/supabase';
import { Living } from '@/looks/Living';
import { backdropOf, BACKDROPS, COVERS, NAME_STYLES, nameFont, THEMES, themeOf } from '@/looks/looks';
import { pickPhoto } from '@/media/pick';
import type { PreparedFile } from '@/media/rules';
import { transferFile } from '@/media/transfer';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Icon } from '@/ui/Icon';
import { Section } from '@/ui/Section';
import { useAction } from '@/ui/useAction';
import { useLines } from '@/ui/useLines';

/** Where hosts dress their bubble. The sample at the top changes as they choose; nothing is shared until they save. */
export default function Customise() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { account } = useAccount();
  const bubble = account?.bubbles.find((b) => b.id === id);
  if (!bubble || bubble.role !== 'admin') return <Redirect href="/" />;
  return <Form bubble={bubble} />;
}

function Form({ bubble }: { bubble: Bubble }) {
  const lines = useLines();
  const router = useRouter();
  const { refresh } = useAccount();
  const action = useAction();
  const [look, setLook] = useState<BubbleLook>(bubble.look);
  const [photo, setPhoto] = useState<PreparedFile | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const theme = themeOf(bubble.id, look);
  const backdrop = backdropOf(bubble.id, look);
  const change = (next: Partial<BubbleLook>) => setLook((current) => ({ ...current, ...next }));

  async function choosePhoto() {
    setProblem(null);
    try {
      const picked = await pickPhoto();
      if (!picked) return;
      setPhoto(picked);
      change({ cover: 'photo' });
    } catch (error) {
      setProblem(error instanceof Error && error.message ? error.message : 'We couldn’t open that photo. Try another one.');
    }
  }

  async function save() {
    const saved = await action.run(async () => {
      const upload = look.cover === 'photo' && photo ? await transferFile(bubble.id, photo, randomUUID(), null, () => undefined) : null;
      await api.setBubbleLook({ bubbleId: bubble.id, theme: look.theme, nameStyle: look.nameStyle, grain: look.grain, cover: look.cover, photoId: upload?.mediaId ?? null, backdrop: look.backdrop });
      await refresh();
    });
    if (saved) router.back();
  }

  const hasPhoto = photo !== null || look.photo !== null;
  const shown = problem ?? action.problem;
  return (
    <SafeAreaView edges={['bottom']} style={styles.screen}>
      <ScrollView contentContainerStyle={styles.body} contentInsetAdjustmentBehavior="automatic">
        <View accessibilityLabel="Preview" style={styles.preview}>
          <Living kind={backdrop} theme={theme} />
          <BubbleBarPreview bubble={{ ...bubble, look }} members={bubble.members} photoUri={photo?.uri} />
          <View style={styles.sample}>
            <View style={styles.theirs}>
              <Text style={styles.theirsText}>who’s bringing the speaker</Text>
            </View>
            <View style={[styles.mine, { backgroundColor: theme.mine }]}>
              <Text style={[styles.mineText, { color: theme.onMine }]}>me, obviously</Text>
            </View>
          </View>
        </View>

        <Section title="Theme">
          <View accessibilityRole="radiogroup" style={styles.wrap}>
            {THEMES.map((item) => (
              <Option across={6} key={item.key} label={item.label} on={theme.key === item.key} onPress={() => change({ theme: item.key })}>
                <LinearGradient colors={[item.a, item.b]} end={{ x: 1, y: 1 }} start={{ x: 0, y: 0 }} style={styles.swatch} />
              </Option>
            ))}
          </View>
        </Section>

        <Section title="Background">
          <View accessibilityRole="radiogroup" style={styles.wrap}>
            {BACKDROPS.map((item) => (
              <Option across={2} key={item.key} label={item.label} on={backdrop === item.key} onPress={() => change({ backdrop: item.key })}>
                <View style={[styles.tile, styles.moving]}>
                  <Living kind={item.key} theme={theme} />
                </View>
              </Option>
            ))}
          </View>
        </Section>

        <Section title="Cover">
          <View accessibilityRole="radiogroup" style={styles.wrap}>
            <Option label="Colour" on={look.cover === null} onPress={() => change({ cover: null })}>
              <LinearGradient colors={[theme.a, theme.b]} end={{ x: 1, y: 1 }} start={{ x: 0, y: 0 }} style={styles.tile} />
            </Option>
            {COVERS.map((item) => (
              <Option key={item.key} label={item.label} on={look.cover === item.key} onPress={() => change({ cover: item.key })}>
                <Image contentFit="cover" source={item.image} style={styles.tile} />
              </Option>
            ))}
            <Option label={hasPhoto ? 'New photo' : 'Your photo'} on={look.cover === 'photo'} onPress={() => void choosePhoto()}>
              {photo ? (
                <Image contentFit="cover" source={{ uri: photo.uri }} style={styles.tile} />
              ) : (
                <View style={[styles.tile, styles.pick]}>
                  <Icon name="photo" size={22} color={colors.ink} />
                </View>
              )}
            </Option>
          </View>
        </Section>

        <Section title="Name">
          <View accessibilityRole="radiogroup" style={styles.names}>
            {NAME_STYLES.map((item) => {
              const on = look.nameStyle === item.key;
              return (
                <Pressable
                  key={item.key}
                  accessibilityRole="radio"
                  accessibilityLabel={`${item.label} name`}
                  accessibilityState={{ selected: on }}
                  onPress={() => change({ nameStyle: item.key })}
                  style={[styles.nameOption, on && lines.chosen]}>
                  <Text numberOfLines={1} style={[styles.nameText, nameFont(item.key, 20)]}>
                    {bubble.name}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Section>

        <View style={styles.grain}>
          <Text style={styles.grainText}>Film grain</Text>
          <Switch accessibilityLabel="Film grain" onValueChange={(grain) => change({ grain })} trackColor={{ true: theme.mine }} value={look.grain} />
        </View>

        {shown ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {shown}
          </Text>
        ) : null}
      </ScrollView>
      <View style={styles.footer}>
        <Button label="Save for everyone" busy={action.busy} onPress={() => void save()} />
      </View>
    </SafeAreaView>
  );
}

/** `across`: how many share one row. */
function Option({ label, on, onPress, children, across = 3 }: { label: string; across?: 2 | 3 | 6; on: boolean; onPress(): void; children: ReactNode }) {
  const lines = useLines();
  return (
    <Pressable accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ selected: on }} onPress={onPress} style={[styles.option, across === 6 ? styles.sixth : across === 2 ? styles.half : styles.third]}>
      <View style={[styles.ring, across !== 6 && styles.wide, on && lines.chosen]}>{children}</View>
      <Text style={[styles.optionText, on && styles.optionOn]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.canvas, flex: 1 },
  body: { gap: 28, padding: 16, paddingBottom: 32 },
  preview: { backgroundColor: colors.canvas, borderColor: colors.edge, borderRadius: 26, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  sample: { gap: 6, padding: 14 },
  theirs: { alignSelf: 'flex-start', backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 18, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 13, paddingVertical: 8 },
  theirsText: { color: colors.ink, fontSize: 16 },
  mine: { alignSelf: 'flex-end', borderRadius: 18, paddingHorizontal: 13, paddingVertical: 8 },
  mineText: { fontSize: 16 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4, rowGap: 14 },
  option: { alignItems: 'center', gap: 6 },
  sixth: { width: '16.66%' },
  half: { paddingHorizontal: 2, width: '50%' },
  third: { paddingHorizontal: 2, width: '33.33%' },
  wide: { alignSelf: 'stretch' },
  ring: { borderColor: 'transparent', borderRadius: 24, borderWidth: 2.5, padding: 3 },
  swatch: { borderRadius: 18, height: 44, width: 44 },
  tile: { borderRadius: 18, height: 76, overflow: 'hidden', width: '100%' },
  moving: { backgroundColor: colors.canvas, height: 96 },
  pick: { alignItems: 'center', backgroundColor: colors.wash, justifyContent: 'center' },
  optionText: { color: colors.quiet, fontSize: 13 },
  optionOn: { color: colors.ink, fontWeight: '600' },
  names: { gap: 8 },
  nameOption: { backgroundColor: colors.card, borderColor: colors.edge, borderRadius: 18, borderWidth: 1.5, justifyContent: 'center', minHeight: 56, paddingHorizontal: 18 },
  nameText: { color: colors.ink },
  grain: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  grainText: { color: colors.ink, fontSize: 20, fontWeight: '700' },
  error: { color: colors.danger, fontSize: 15 },
  footer: { padding: 16 },
});
