import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';

import { useAccount } from '@/account/AccountProvider';
import { InviteDeck } from '@/account/InviteDeck';
import { orderInvitations } from '@/account/invitations';

/** Invitations as cards. Opened with the ones to show, or with `all` to go back through everything still pending. */
export default function InviteCards() {
  const { ids, all } = useLocalSearchParams<{ ids?: string; all?: string }>();
  const { account } = useAccount();
  const router = useRouter();
  // Kept as it was on opening, so answering one does not change the cards being swiped.
  const [deck] = useState(() => {
    const pending = orderInvitations(account?.invitations ?? []);
    const wanted = ids ? ids.split(',') : [];
    return all ? pending : pending.filter((invitation) => wanted.includes(invitation.id));
  });

  return (
    <InviteDeck
      invitations={deck}
      onDone={(joined) => {
        router.dismissTo('/');
        // One new bubble is worth going straight into; several are found on Home.
        if (joined.length === 1) router.push({ pathname: '/front/[id]', params: { id: joined[0]! } });
      }}
    />
  );
}
