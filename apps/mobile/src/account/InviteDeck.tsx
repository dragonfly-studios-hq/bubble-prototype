import { toBubbleError, type ReceivedInvitation } from '@bubble/shared';
import { useEffect, useRef, useState } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, Text, useColorScheme, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Glass } from '@/front/Glass';
import { useAuth } from '@/auth/AuthProvider';
import { CoverArt } from '@/looks/CoverArt';
import { nameFont, themeOf, TOPS } from '@/looks/looks';
import { api } from '@/lib/supabase';
import { colors } from '@/theme';
import { Icon } from '@/ui/Icon';
import { useAccount } from './AccountProvider';
import { acceptTarget } from './invitations';
import { markInvitationsSeen } from './seen';

const SWIPE = 110;

const peopleLine = (invitation: ReceivedInvitation) =>
  [invitation.invitedBy ? `Invited by ${invitation.invitedBy}` : 'Invited you', invitation.members === 1 ? '1 person' : `${invitation.members} people`].join(' · ');

/** One invitation as a card: the bubble's cover, and under a pane of glass what it is and who is in it. */
export function InviteCard({ invitation, height }: { invitation: ReceivedInvitation; height: number }) {
  const { bubble } = invitation;
  return (
    <View style={[styles.card, { height }]}>
      <CoverArt bubble={bubble} />
      <View style={styles.from}>
        <Glass style={styles.fromPill}>
          <Text numberOfLines={1} style={styles.fromText}>
            {invitation.invitedBy ? `${invitation.invitedBy} invited you` : 'You’re invited'}
          </Text>
        </Glass>
      </View>
      <View style={styles.pane}>
        <Glass style={styles.paneGlass}>
          <View style={styles.paneBody}>
            <Text accessibilityRole="header" numberOfLines={2} style={[styles.name, nameFont(bubble.look.nameStyle, 28)]}>
              {invitation.bubbleName}
            </Text>
            {invitation.description ? (
              <Text numberOfLines={3} style={styles.about}>
                {invitation.description}
              </Text>
            ) : null}
            <Text style={styles.meta}>{peopleLine(invitation)}</Text>
          </View>
        </Glass>
      </View>
    </View>
  );
}

type Props = { invitations: ReceivedInvitation[]; onDone(joined: string[]): void };

/**
 * Invitations one at a time, as cards. Swipe right or tap Join to come in; swipe left or tap Skip to decide later: a skipped
 * invitation stays where pending invitations are kept. Each one is marked as shown as it is answered, so it is not offered again.
 */
export function InviteDeck({ invitations, onDone }: Props) {
  const { linkToken, dismissLink, refresh } = useAccount();
  const userId = useAuth().session?.user.id;
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const dark = useColorScheme() === 'dark';
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [pan] = useState(() => new Animated.ValueXY());
  const joined = useRef<string[]>([]);
  const finished = useRef(false);

  const top = invitations[index];
  const next = invitations[index + 1];
  const cardHeight = Math.min(height * 0.56, 520);

  const finish = async () => {
    if (finished.current) return;
    finished.current = true;
    await refresh();
    onDone(joined.current);
  };

  const mark = (ids: string[]) => (userId ? markInvitationsSeen(userId, ids) : Promise.resolve());

  const advance = () => {
    pan.setValue({ x: 0, y: 0 });
    setProblem(null);
    if (index + 1 >= invitations.length) void finish();
    else setIndex(index + 1);
  };

  const skip = async () => {
    if (!top) return;
    await mark([top.id]);
    advance();
  };

  /** Returns whether the invitation was accepted, so a card that could not be taken goes back. */
  const join = async (): Promise<boolean> => {
    if (!top) return false;
    setBusy(true);
    setProblem(null);
    try {
      await api.acceptInvite(acceptTarget(top, linkToken));
      if (top.fromLink) await dismissLink();
      joined.current.push(top.bubble.id);
      await mark([top.id]);
      setBusy(false);
      advance();
      return true;
    } catch (error) {
      const failure = toBubbleError(error);
      setProblem(failure.message);
      setBusy(false);
      if (failure.code === 'invitation_unavailable') {
        await mark([top.id]);
        setTimeout(advance, 1400);
      }
      return false;
    }
  };

  const later = async () => {
    await mark(invitations.slice(index).map((invitation) => invitation.id));
    await finish();
  };

  const fling = (direction: 1 | -1) => {
    Animated.timing(pan, { toValue: { x: direction * width * 1.3, y: 0 }, duration: 200, useNativeDriver: false }).start(async () => {
      if (direction === -1) return skip();
      if (!(await join())) Animated.spring(pan, { toValue: { x: 0, y: 0 }, useNativeDriver: false }).start();
    });
  };

  // The responder is made once, so it reads the latest of everything through this.
  const latest = useRef({ fling, busy });
  useEffect(() => {
    latest.current = { fling, busy };
  });
  // The handlers only read `latest` when a touch happens, never while rendering.
  // eslint-disable-next-line react-hooks/refs
  const [responder] = useState(() =>
    PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) => !latest.current.busy && Math.abs(g.dx) > 10 && Math.abs(g.dx) > Math.abs(g.dy),
      onPanResponderMove: Animated.event([null, { dx: pan.x, dy: pan.y }], { useNativeDriver: false }),
      onPanResponderRelease: (_e, g) => {
        if (g.dx > SWIPE || g.vx > 0.9) latest.current.fling(1);
        else if (g.dx < -SWIPE || g.vx < -0.9) latest.current.fling(-1);
        else Animated.spring(pan, { toValue: { x: 0, y: 0 }, friction: 6, useNativeDriver: false }).start();
      },
      onPanResponderTerminate: () => Animated.spring(pan, { toValue: { x: 0, y: 0 }, useNativeDriver: false }).start(),
    }),
  );

  useEffect(() => {
    if (invitations.length === 0) void finish();
    // Only on opening: an empty deck has nothing to show.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!top) return null;

  const rotate = pan.x.interpolate({ inputRange: [-width, 0, width], outputRange: ['-12deg', '0deg', '12deg'] });
  const joinOpacity = pan.x.interpolate({ inputRange: [0, SWIPE], outputRange: [0, 1], extrapolate: 'clamp' });
  const skipOpacity = pan.x.interpolate({ inputRange: [-SWIPE, 0], outputRange: [1, 0], extrapolate: 'clamp' });
  const behind = pan.x.interpolate({ inputRange: [-width, 0, width], outputRange: [1, 0.94, 1], extrapolate: 'clamp' });
  const background = dark ? colors.canvas : TOPS[themeOf(top.bubble.id, top.bubble.look).key];

  return (
    <View style={[styles.screen, { backgroundColor: background, paddingBottom: insets.bottom + 16, paddingTop: insets.top + 8 }]}>
      <View style={styles.head}>
        <View style={styles.headWords}>
          <Text accessibilityRole="header" style={styles.title}>
            You’re invited
          </Text>
          <Text style={styles.count}>{invitations.length === 1 ? 'Join, or decide later' : `${index + 1} of ${invitations.length}`}</Text>
        </View>
        <Pressable accessibilityHint="Keeps the rest as pending invitations" accessibilityLabel="Decide later" accessibilityRole="button" hitSlop={10} onPress={() => void later()} style={styles.later}>
          <Text style={styles.laterText}>Later</Text>
        </Pressable>
      </View>

      <View style={styles.stage}>
        {next ? (
          <Animated.View key={next.id} pointerEvents="none" style={[styles.layer, { transform: [{ scale: behind }] }]}>
            <InviteCard height={cardHeight} invitation={next} />
          </Animated.View>
        ) : null}
        <Animated.View key={top.id} {...responder.panHandlers} style={[styles.layer, { transform: [{ translateX: pan.x }, { translateY: pan.y }, { rotate }] }]}>
          <InviteCard height={cardHeight} invitation={top} />
          <Animated.View pointerEvents="none" style={[styles.stamp, styles.stampJoin, { opacity: joinOpacity }]}>
            <Text style={[styles.stampText, { color: '#2e8b57' }]}>JOIN</Text>
          </Animated.View>
          <Animated.View pointerEvents="none" style={[styles.stamp, styles.stampSkip, { opacity: skipOpacity }]}>
            <Text style={[styles.stampText, { color: '#635b6b' }]}>LATER</Text>
          </Animated.View>
        </Animated.View>
      </View>

      <Text accessibilityRole={problem ? 'alert' : undefined} style={[styles.hint, problem ? styles.problem : null]}>
        {problem ?? 'Swipe right to join, left to decide later'}
      </Text>

      <View style={styles.buttons}>
        <View style={styles.flex}>
          <Glass press style={styles.glassButton}>
            <Pressable accessibilityRole="button" accessibilityLabel="Skip for now" disabled={busy} onPress={() => fling(-1)} style={styles.press}>
              <Icon name="xmark" size={16} color={colors.ink} />
              <Text style={styles.skipText}>Skip</Text>
            </Pressable>
          </Glass>
        </View>
        <View style={styles.flex}>
          <Pressable accessibilityRole="button" accessibilityLabel={`Join ${top.bubbleName}`} accessibilityState={{ busy, disabled: busy }} disabled={busy} onPress={() => fling(1)} style={({ pressed }) => [styles.join, (pressed || busy) && styles.dim]}>
            <Icon name="checkmark" size={16} color={colors.onBrand} />
            <Text style={styles.joinText}>{busy ? 'Joining…' : 'Join'}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: 20 },
  head: { alignItems: 'flex-start', flexDirection: 'row', justifyContent: 'space-between' },
  headWords: { flex: 1, gap: 2 },
  title: { color: colors.ink, fontSize: 32, fontWeight: '800', letterSpacing: -0.8 },
  count: { color: colors.ink, fontSize: 16, fontWeight: '600', opacity: 0.65 },
  later: { backgroundColor: 'rgba(127,127,140,0.22)', borderRadius: 19, justifyContent: 'center', minHeight: 38, paddingHorizontal: 16 },
  laterText: { color: colors.ink, fontSize: 15, fontWeight: '700' },
  stage: { flex: 1, justifyContent: 'center' },
  layer: { left: 0, position: 'absolute', right: 0 },
  card: { backgroundColor: colors.wash, borderRadius: 36, overflow: 'hidden', shadowColor: '#000', shadowOffset: { height: 10, width: 0 }, shadowOpacity: 0.18, shadowRadius: 22 },
  from: { left: 16, position: 'absolute', top: 16 },
  fromPill: { borderRadius: 18 },
  fromText: { color: colors.ink, fontSize: 14, fontWeight: '700', paddingHorizontal: 14, paddingVertical: 8 },
  pane: { bottom: 12, left: 12, position: 'absolute', right: 12 },
  paneGlass: { borderRadius: 28, overflow: 'hidden' },
  paneBody: { gap: 6, padding: 18 },
  name: { color: colors.ink },
  about: { color: colors.ink, fontSize: 16, lineHeight: 22, opacity: 0.85 },
  meta: { color: colors.quiet, fontSize: 14, fontWeight: '600' },
  stamp: { borderRadius: 12, borderWidth: 3, paddingHorizontal: 12, paddingVertical: 4, position: 'absolute', top: 62 },
  stampJoin: { borderColor: '#2e8b57', left: 20, transform: [{ rotate: '-12deg' }] },
  stampSkip: { borderColor: '#635b6b', right: 20, transform: [{ rotate: '12deg' }] },
  stampText: { fontSize: 26, fontWeight: '900', letterSpacing: 1 },
  hint: { color: colors.ink, fontSize: 14, fontWeight: '500', opacity: 0.6, paddingVertical: 10, textAlign: 'center' },
  problem: { color: colors.danger, opacity: 1 },
  buttons: { flexDirection: 'row', gap: 12 },
  flex: { flex: 1 },
  glassButton: { borderRadius: 28 },
  press: { alignItems: 'center', flexDirection: 'row', gap: 8, height: 56, justifyContent: 'center' },
  skipText: { color: colors.ink, fontSize: 18, fontWeight: '700' },
  join: { alignItems: 'center', backgroundColor: colors.brand, borderRadius: 28, flexDirection: 'row', gap: 8, height: 56, justifyContent: 'center' },
  joinText: { color: colors.onBrand, fontSize: 18, fontWeight: '700' },
  dim: { opacity: 0.6 },
});
