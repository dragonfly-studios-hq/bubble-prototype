import type { AccountDeletion } from '@bubble/shared';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text } from 'react-native';

import { api } from '@/lib/supabase';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Section } from '@/ui/Section';
import { useAction } from '@/ui/useAction';
import { deletionDate } from './rules';

type State = { status: 'loading' } | { status: 'error' } | { status: 'ready'; deletion: AccountDeletion };

/** Deleting an account waits seven days, so a mistake or a stolen phone can still be undone. */
export function DeletionPanel() {
  const action = useAction();
  const [state, setState] = useState<State>({ status: 'loading' });

  useEffect(() => {
    let live = true;
    api
      .getAccountDeletion()
      .then((deletion) => live && setState({ status: 'ready', deletion }))
      .catch(() => live && setState({ status: 'error' }));
    return () => {
      live = false;
    };
  }, []);

  const request = () =>
    action.run(async () => setState({ status: 'ready', deletion: await api.requestAccountDeletion() }));
  const cancel = () =>
    action.run(async () => {
      await api.cancelAccountDeletion();
      setState({ status: 'ready', deletion: null });
    });

  function confirmRequest() {
    Alert.alert(
      'Delete your account?',
      'In 7 days your profile, posts, replies, messages and photos are permanently deleted. If you’re the only host of a bubble, another member takes over, or the bubble closes if you’re its only member. You can cancel any time before then.',
      [
        { text: 'Keep my account', style: 'cancel' },
        { text: 'Delete my account', style: 'destructive', onPress: () => void request() },
      ],
    );
  }

  if (state.status === 'loading') return <ActivityIndicator color={colors.brand} />;
  const deletion = state.status === 'ready' ? state.deletion : null;
  return (
    <Section
      title="Delete account"
      hint={
        deletion
          ? `Your account is scheduled to be deleted on ${deletionDate(deletion.deleteAfter)}. Until then you can use bubbled as usual, or cancel.`
          : 'Permanently deletes your profile and everything you’ve shared. There’s a 7 day wait first.'
      }>
      {state.status === 'error' ? <Text style={styles.error}>Couldn’t check your account. Try again later.</Text> : null}
      {deletion ? (
        <Button label="Cancel deletion" busy={action.busy} onPress={() => void cancel()} />
      ) : state.status === 'ready' ? (
        <Button label="Delete my account" variant="danger" busy={action.busy} onPress={confirmRequest} />
      ) : null}
      {action.problem ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {action.problem}
        </Text>
      ) : null}
    </Section>
  );
}

const styles = StyleSheet.create({
  error: { color: colors.danger, fontSize: 15 },
});
