// The pictures on the welcome pages: small mock-ups of the real cards, in the same candy colors.
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Easing, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { Rated } from '@/front/Bubbles';
import { FILMS, PLAIN_LOOK, THEMES } from '@/looks/looks';
import { SoapBubble } from '@/looks/SoapBubble';
import { colors } from '@/theme';
import { Avatar } from '@/ui/Avatar';
import { Icon } from '@/ui/Icon';
import type { ArtKey } from './slides';

const CANDY = { pink: '#ffc7e3', blue: '#bfdcff', mint: '#b5ebe3', yellow: '#ffe59a', lilac: '#dccfff' };
const look = (theme: (typeof THEMES)[number]['key']) => ({ ...PLAIN_LOOK, theme });

/** Bobs gently, each on its own beat, so the page feels alive without being busy. */
function Float({ children, style, delay = 0, rise = 8, turn }: { children: ReactNode; style?: StyleProp<ViewStyle>; delay?: number; rise?: number; turn?: string }) {
  const [bob] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(bob, { delay, duration: 1900, easing: Easing.inOut(Easing.sin), toValue: 1, useNativeDriver: true }),
        Animated.timing(bob, { duration: 1900, easing: Easing.inOut(Easing.sin), toValue: 0, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [bob, delay]);
  const lift = bob.interpolate({ inputRange: [0, 1], outputRange: [rise / 2, -rise / 2] });
  return <Animated.View style={[style, { transform: [{ translateY: lift }, { rotate: turn ?? '0deg' }] }]}>{children}</Animated.View>;
}

function Card({ color, children, style }: { color: string; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[s.card, { backgroundColor: color }, style]}>{children}</View>;
}

const Reaction = ({ icon, count }: { icon: string; count: number }) => (
  <View style={s.reaction}>
    <Icon name={icon} size={13} color={colors.paperInk} />
    <Text style={s.reactionText}>{count}</Text>
  </View>
);

function People() {
  return (
    <View style={s.people}>
      {['M', 'D', 'K'].map((initial, i) => (
        <View key={initial} style={[s.person, i > 0 && { marginLeft: -14 }]}>
          <Avatar initial={initial} seed={`tour-${initial}`} size={50} />
        </View>
      ))}
    </View>
  );
}

function BubbleArt() {
  return (
    <View style={s.stage}>
      <Float delay={200} rise={12} style={{ left: 22, position: 'absolute', top: 16 }}>
        <SoapBubble bubble={{ id: 'tour-small-a', look: look('lagoon') }} size={84} />
      </Float>
      <Float delay={700} rise={10} style={{ bottom: 20, position: 'absolute', right: 26 }}>
        <SoapBubble bubble={{ id: 'tour-small-b', look: look('butter') }} size={96} />
      </Float>
      <Float delay={1100} rise={8} style={{ position: 'absolute', right: 40, top: 6 }}>
        <SoapBubble bubble={{ id: 'tour-small-c', look: look('cherry') }} size={52} />
      </Float>
      <Float rise={14}>
        <View style={s.big}>
          <SoapBubble bubble={{ id: 'tour-big', look: look('pearl') }} size={238} />
          <View style={s.inside}>
            <People />
            <Text style={s.insideName}>Sunday Crew</Text>
            <Text style={s.insideMeta}>3 members</Text>
          </View>
        </View>
      </Float>
    </View>
  );
}

function UpdatesArt() {
  return (
    <View style={s.stage}>
      <Float rise={10} turn="-4deg" style={{ position: 'absolute', top: 6, width: '86%' }}>
        <Card color={CANDY.pink}>
          <View style={s.who}>
            <Avatar initial="M" seed="tour-M" size={34} />
            <Text style={s.name}>Maya</Text>
          </View>
          <Text style={s.post}>Finally got the keys to the new place!</Text>
          <View style={s.reactions}>
            <Reaction icon="heart.fill" count={6} />
            <Reaction icon="sparkles" count={3} />
          </View>
        </Card>
      </Float>
      <Float delay={600} rise={10} turn="3deg" style={{ bottom: 8, position: 'absolute', right: 14, width: '78%' }}>
        <Card color={CANDY.blue}>
          <View style={s.who}>
            <Avatar initial="D" seed="tour-D" size={34} />
            <Text style={s.name}>Dev</Text>
          </View>
          <View style={s.photo}>
            <LinearGradient colors={['#ffb3d6', '#9ccdf5']} style={StyleSheet.absoluteFill} />
            <Image contentFit="cover" source={FILMS[1]} style={[StyleSheet.absoluteFill, { opacity: 0.5 }]} />
            <Icon name="photo" size={30} color="#ffffff" />
          </View>
          <Text style={s.post}>Trail was unreal today</Text>
        </Card>
      </Float>
    </View>
  );
}

function AskArt() {
  return (
    <View style={s.stage}>
      <Float rise={10} turn="-3deg" style={{ position: 'absolute', top: 8, width: '88%' }}>
        <Card color={CANDY.yellow}>
          <View style={s.who}>
            <Avatar initial="K" seed="tour-K" size={34} />
            <Text style={s.name}>Kabir asked</Text>
          </View>
          <Text style={s.post}>Anyone know a good ramen spot?</Text>
        </Card>
      </Float>
      <Float delay={500} rise={10} turn="2deg" style={{ bottom: 6, position: 'absolute', right: 10, width: '86%' }}>
        <Card color={CANDY.lilac}>
          <View style={s.who}>
            <Avatar initial="M" seed="tour-M" size={34} />
            <Text style={s.name}>Maya recommends</Text>
          </View>
          <Text style={s.post}>Tonkotsu House. Get the spicy one.</Text>
          <Rated n={5} size={20} />
        </Card>
      </Float>
    </View>
  );
}

function PlansArt() {
  return (
    <View style={s.stage}>
      <Float rise={10} turn="-2deg" style={{ width: '88%' }}>
        <Card color={CANDY.mint} style={{ gap: 14 }}>
          <View style={s.planTop}>
            <View style={s.sticker}>
              <Text style={s.stickerMonth}>SAT</Text>
              <Text style={s.stickerDay}>14</Text>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={s.plan}>Sunday hike</Text>
              <Text style={s.planMeta}>Mt. Tam · 9:00 AM</Text>
            </View>
          </View>
          <View style={s.planFoot}>
            <People />
            <Text style={s.planMeta}>3 going</Text>
          </View>
          <View style={s.rsvp}>
            <View style={[s.pill, { backgroundColor: colors.paperInk }]}>
              <Icon name="checkmark" size={14} color="#ffffff" />
              <Text style={[s.pillText, { color: '#ffffff' }]}>I’m in</Text>
            </View>
            <View style={[s.pill, { backgroundColor: colors.veil }]}>
              <Text style={s.pillText}>Maybe</Text>
            </View>
          </View>
        </Card>
      </Float>
      <Float delay={900} rise={12} style={{ position: 'absolute', right: 18, top: 0 }}>
        <SoapBubble bubble={{ id: 'tour-plan', look: look('cherry') }} size={64} />
      </Float>
    </View>
  );
}

function Polaroid({ colors: tints, caption, film }: { colors: [string, string]; caption: string; film: number }) {
  return (
    <View style={s.polaroid}>
      <View style={s.frame}>
        <LinearGradient colors={tints} end={{ x: 1, y: 1 }} start={{ x: 0, y: 0 }} style={StyleSheet.absoluteFill} />
        <Image contentFit="cover" source={FILMS[film]} style={[StyleSheet.absoluteFill, { opacity: 0.45 }]} />
      </View>
      <Text style={s.caption}>{caption}</Text>
    </View>
  );
}

function MemoriesArt() {
  return (
    <View style={s.stage}>
      <Float delay={300} rise={8} turn="-9deg" style={{ left: 12, position: 'absolute', top: 14 }}>
        <Polaroid caption="Lake weekend" colors={['#7ad3cb', '#2b8be0']} film={0} />
      </Float>
      <Float delay={800} rise={8} turn="8deg" style={{ position: 'absolute', right: 10, top: 26 }}>
        <Polaroid caption="Dev’s birthday" colors={['#ffd84d', '#f7b7a0']} film={2} />
      </Float>
      <Float rise={10} turn="-1deg" style={{ bottom: 6, position: 'absolute' }}>
        <Polaroid caption="Last summer" colors={['#f3a9cf', '#a98bff']} film={3} />
      </Float>
    </View>
  );
}

export function Art({ kind }: { kind: ArtKey }) {
  switch (kind) {
    case 'bubble':
      return <BubbleArt />;
    case 'updates':
      return <UpdatesArt />;
    case 'ask':
      return <AskArt />;
    case 'plans':
      return <PlansArt />;
    case 'memories':
      return <MemoriesArt />;
  }
}

const s = StyleSheet.create({
  stage: { alignItems: 'center', flex: 1, justifyContent: 'center', marginHorizontal: 24, maxHeight: 340, alignSelf: 'stretch' },
  big: { alignItems: 'center', height: 238, justifyContent: 'center', width: 238 },
  inside: { alignItems: 'center', gap: 4, position: 'absolute' },
  insideName: { color: colors.paperInk, fontSize: 22, fontWeight: '800', letterSpacing: -0.5, marginTop: 6 },
  insideMeta: { color: colors.onPaper, fontSize: 14, fontWeight: '600' },
  people: { flexDirection: 'row' },
  person: { borderColor: '#ffffff', borderRadius: 28, borderWidth: 3 },
  card: { borderRadius: 26, gap: 10, padding: 16, shadowColor: '#000', shadowOffset: { height: 6, width: 0 }, shadowOpacity: 0.12, shadowRadius: 14 },
  who: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  name: { color: colors.onPaper, fontSize: 15, fontWeight: '700' },
  post: { color: colors.paperInk, fontSize: 19, fontWeight: '700', letterSpacing: -0.4, lineHeight: 24 },
  reactions: { flexDirection: 'row', gap: 8 },
  reaction: { alignItems: 'center', backgroundColor: colors.veil, borderRadius: 15, flexDirection: 'row', gap: 5, height: 30, paddingHorizontal: 11 },
  reactionText: { color: colors.paperInk, fontSize: 14, fontWeight: '700' },
  photo: { alignItems: 'center', borderRadius: 16, height: 86, justifyContent: 'center', overflow: 'hidden' },
  planTop: { alignItems: 'center', flexDirection: 'row', gap: 14 },
  sticker: { alignItems: 'center', backgroundColor: '#ffffff', borderRadius: 16, height: 64, justifyContent: 'center', width: 58 },
  stickerMonth: { color: '#c02a7c', fontSize: 12, fontWeight: '800', letterSpacing: 0.6 },
  stickerDay: { color: colors.paperInk, fontSize: 26, fontWeight: '800', marginTop: -2 },
  plan: { color: colors.paperInk, fontSize: 24, fontWeight: '800', letterSpacing: -0.6 },
  planMeta: { color: colors.onPaper, fontSize: 15, fontWeight: '600' },
  planFoot: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  rsvp: { flexDirection: 'row', gap: 10 },
  pill: { alignItems: 'center', borderRadius: 19, flexDirection: 'row', gap: 6, height: 38, justifyContent: 'center', paddingHorizontal: 18 },
  pillText: { color: colors.paperInk, fontSize: 15, fontWeight: '700' },
  polaroid: { backgroundColor: '#ffffff', borderRadius: 10, gap: 8, padding: 8, paddingBottom: 12, shadowColor: '#000', shadowOffset: { height: 6, width: 0 }, shadowOpacity: 0.18, shadowRadius: 12 },
  frame: { borderRadius: 4, height: 128, overflow: 'hidden', width: 150 },
  caption: { color: '#3a3340', fontSize: 14, fontStyle: 'italic', fontWeight: '600', textAlign: 'center' },
});
