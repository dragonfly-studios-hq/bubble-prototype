import { Stack } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AccountProvider, useAccount } from '@/account/AccountProvider';
import { useAuth } from '@/auth/AuthProvider';
import { LiveProvider } from '@/live/LiveProvider';
import { PushEffects } from '@/notifications/PushEffects';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';

/** A link or notification that opens the app straight onto a page still gets the main page underneath it. */
export const unstable_settings = { anchor: '(tabs)' };

function HeaderAction({ label, onPress }: { label: string; onPress(): void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={8} onPress={onPress}>
      <Text style={styles.headerAction}>{label}</Text>
    </Pressable>
  );
}

/** Introducing two guests starts on the plan, which sits in a frame. Screens above a frame get no back button of their own. */
const fromPlan = (params: object | undefined) => !!params && 'among' in params;

function Gate() {
  const { status, account, problem, refresh } = useAccount();
  const { signOut } = useAuth();

  if (!account) {
    return (
      <SafeAreaView style={styles.screen}>
        <View style={styles.body}>
          {status === 'error' ? (
            <>
              <Text accessibilityRole="header" style={styles.title}>
                Couldn’t load your account
              </Text>
              <Text style={styles.copy}>{problem}</Text>
              <Button label="Try again" onPress={refresh} />
              <Button label="Sign out" variant="quiet" onPress={() => signOut()} />
            </>
          ) : (
            <ActivityIndicator color={colors.brand} size="large" />
          )}
        </View>
      </SafeAreaView>
    );
  }

  const needsName = account.displayName === null;
  return (
    <>
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.canvas } }}>
      <Stack.Protected guard={needsName}>
        <Stack.Screen name="name" />
      </Stack.Protected>
      <Stack.Protected guard={!needsName}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="invites" options={{ headerShown: true, title: 'Join a bubble', headerBackTitle: 'Back' }} />
        <Stack.Screen name="invite-to/[invitationId]" options={{ presentation: 'formSheet', contentStyle: { backgroundColor: colors.canvas }, sheetAllowedDetents: [0.62, 1], sheetGrabberVisible: true, sheetCornerRadius: 28 }} />
        <Stack.Screen name="create-bubble" options={{ headerShown: true, title: 'New bubble', headerBackTitle: 'Back' }} />
        <Stack.Screen name="bubble/[id]" />
        <Stack.Screen name="person/[userId]" />
        <Stack.Screen name="thread/[messageId]" />
        <Stack.Screen name="agent" options={{ headerShown: true, title: 'bubbled', headerBackTitle: 'Chats' }} />
        <Stack.Screen name="settings" options={{ headerShown: true, title: 'Settings', headerBackTitle: 'You' }} />
        <Stack.Screen name="bring/[bubbleId]" options={{ headerShown: true, title: 'Bring someone in', headerBackTitle: 'Back' }} />
        <Stack.Screen name="recommendations/[id]" options={{ headerShown: true, title: 'Recommendations', headerBackTitle: 'Back' }} />
        <Stack.Screen name="customise/[id]" options={{ headerShown: true, title: 'Make it yours', headerBackTitle: 'Back' }} />
        <Stack.Screen name="edit-bubble/[id]" options={{ headerShown: true, title: 'Edit bubble', headerBackTitle: 'Back' }} />
        <Stack.Screen name="add-to-list/[bubbleId]" options={{ headerShown: true, title: 'Add to the List', headerBackTitle: 'Cancel' }} />
        <Stack.Screen name="compare/[bubbleId]" />
        <Stack.Screen name="question/[bubbleId]" options={{ headerShown: true, title: 'Daily question', headerBackTitle: 'Back' }} />
        <Stack.Screen name="write-question/[bubbleId]" options={{ headerShown: true, title: 'Ask your own', headerBackTitle: 'Cancel' }} />
        <Stack.Screen name="titles/[bubbleId]" options={{ headerShown: true, title: 'Titles', headerBackTitle: 'Back' }} />
        <Stack.Screen name="games/[bubbleId]" options={{ headerShown: true, title: 'Games', headerBackTitle: 'Back' }} />
        <Stack.Screen name="game/[id]" options={{ headerShown: true, title: 'Game', headerBackTitle: 'Back' }} />
        <Stack.Screen name="new-game/[bubbleId]" options={{ headerShown: true, title: 'New game', headerBackTitle: 'Cancel' }} />
        {/* Dark in both modes, like a cover. */}
        <Stack.Screen name="sunday/[bubbleId]" options={{ animation: 'fade', statusBarStyle: 'light' }} />
        <Stack.Screen name="season/[bubbleId]" options={{ animation: 'fade', statusBarStyle: 'light' }} />
        <Stack.Screen name="album/[eventId]" />
        <Stack.Screen name="keep/[bubbleId]" options={{ headerShown: true, title: 'Make it Lore', headerBackTitle: 'Cancel' }} />
        <Stack.Screen name="merged/[mergeId]" options={{ animation: 'fade', statusBarStyle: 'light' }} />
        <Stack.Screen name="call-it/[bubbleId]" options={{ headerShown: true, title: 'Call it', headerBackTitle: 'Cancel' }} />
        <Stack.Screen name="bets/[bubbleId]" options={{ headerShown: true, title: 'Bets', headerBackTitle: 'Back' }} />
        <Stack.Screen name="merge/[bubbleId]" options={{ headerShown: true, title: 'Merge', headerBackTitle: 'Cancel' }} />
        <Stack.Screen name="catch-up" options={{ headerShown: true, title: 'Everything', headerBackTitle: 'Back' }} />
        <Stack.Screen name="events/[bubbleId]" options={{ headerShown: true, headerBackTitle: 'Back' }} />
        <Stack.Screen name="new-event" options={{ headerShown: true, title: 'Make a plan', headerBackTitle: 'Cancel' }} />
        <Stack.Screen name="calendar" options={{ headerShown: true, title: 'Calendar', headerBackTitle: 'Back' }} />
        <Stack.Screen name="plans" options={{ headerShown: true, title: 'Upcoming plans', headerBackTitle: 'Back' }} />
        <Stack.Screen name="event/[eventId]" options={{ presentation: 'modal' }} />
        <Stack.Screen
          name="edit-event/[eventId]"
          options={({ navigation }) => ({
            headerShown: true,
            title: 'Edit plan',
            headerBackTitle: 'Cancel',
            // Opened from the plan frame, which has no back button of its own to show.
            headerLeft: () => <HeaderAction label="Cancel" onPress={() => navigation.goBack()} />,
          })}
        />
        <Stack.Screen name="new-post" options={{ headerShown: true, title: 'Spill the tea', headerBackTitle: 'Cancel' }} />
        <Stack.Screen name="post/[postId]" options={{ headerShown: true, headerBackTitle: 'Back' }} />
        <Stack.Screen name="messages/new" options={{ headerShown: true, title: 'New message', headerBackTitle: 'Cancel' }} />
        <Stack.Screen name="messages/[userId]" options={{ headerShown: true, headerBackTitle: 'Back' }} />
        <Stack.Screen
          name="introduce/index"
          options={({ navigation, route }) => ({
            headerShown: true,
            title: 'Introduce',
            headerBackTitle: 'Back',
            ...(fromPlan(route.params) && { presentation: 'modal', headerLeft: () => <HeaderAction label="Cancel" onPress={() => navigation.goBack()} /> }),
          })}
        />
        <Stack.Screen
          name="introduce/[userId]"
          options={({ navigation, route }) => ({
            headerShown: true,
            title: 'Introduce',
            headerBackTitle: 'Back',
            ...(fromPlan(route.params) && { presentation: 'modal', headerLeft: () => <HeaderAction label="Back" onPress={() => navigation.goBack()} /> }),
          })}
        />
        <Stack.Screen name="add-people/[bubbleId]" options={{ headerShown: true, title: 'Add people', headerBackTitle: 'Back' }} />
        <Stack.Screen name="notifications" options={{ headerShown: true, title: 'Notifications', headerBackTitle: 'Back' }} />
      </Stack.Protected>
    </Stack>
    {needsName ? null : <PushEffects />}
    </>
  );
}

export default function Layout() {
  const { session } = useAuth();
  if (!session) return null;
  return (
    <LiveProvider userId={session.user.id}>
      <AccountProvider>
        <Gate />
      </AccountProvider>
    </LiveProvider>
  );
}

const styles = StyleSheet.create({
  headerAction: { color: colors.brand, fontSize: 17, fontWeight: '600', paddingHorizontal: 8 },
  screen: { flex: 1, backgroundColor: colors.canvas },
  body: { flex: 1, gap: 16, justifyContent: 'center', paddingHorizontal: 28 },
  title: { color: colors.ink, fontSize: 28, fontWeight: '700' },
  copy: { color: colors.quiet, fontSize: 18 },
});
