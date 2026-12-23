import { schemas, type Bubble } from '@bubble/shared';
import { useState } from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';

import { inviteLink } from '@/bubbles/rules';
import { api } from '@/lib/supabase';
import { colors } from '@/theme';
import { Button } from '@/ui/Button';
import { Field } from '@/ui/Field';

export type Act = (action: () => Promise<void>) => Promise<boolean>;
export type Issued = { email: string | null; token: string };

const emailProps = {
  autoCapitalize: 'none',
  autoComplete: 'email',
  autoCorrect: false,
  keyboardType: 'email-address',
  placeholder: 'name@example.com',
  returnKeyType: 'send',
  textContentType: 'emailAddress',
} as const;

export function InviteForm({ bubble, busy, act, onIssued }: { bubble: Bubble; busy: boolean; act: Act; onIssued(issued: Issued): void }) {
  const [address, setAddress] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  async function submit() {
    const parsed = schemas.email.safeParse(address);
    if (!parsed.success) {
      setProblem(parsed.error.issues[0]?.message ?? 'Enter a valid email address.');
      return;
    }
    setProblem(null);
    const ok = await act(async () => {
      const issued = await api.createInvite(bubble.id, parsed.data);
      onIssued({ email: parsed.data, token: issued.token });
    });
    if (ok) setAddress('');
  }

  return (
    <View style={styles.stack}>
      <Field label="Invite by email" value={address} onChangeText={setAddress} onSubmitEditing={submit} {...emailProps} />
      {problem ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {problem}
        </Text>
      ) : null}
      <Button label="Create invitation" busy={busy} onPress={submit} />
    </View>
  );
}

// The raw token is only available right now, so the link has to be handed over from this card.
export function IssuedCard({ bubbleName, issued, onDone }: { bubbleName: string; issued: Issued; onDone(): void }) {
  const link = inviteLink(issued.token);
  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.cardTitle}>
        {issued.email ? `Invitation ready for ${issued.email}` : 'Invite link ready'}
      </Text>
      <Text style={styles.copy}>
        {issued.email
          ? 'It works only for that email address and expires in 7 days. Send it yourself for now; automatic email delivery comes later.'
          : 'It works once and expires in 7 days, so send it to one person. You can only see it now.'}
      </Text>
      <Button label="Share invitation link" onPress={() => Share.share({ message: `Join ${bubbleName} on Bubbles: ${link}` })} />
      <Button label="Done" variant="quiet" onPress={onDone} />
    </View>
  );
}

export function InviteLinkButton({ busy, act, bubble, onIssued }: { bubble: Bubble; busy: boolean; act: Act; onIssued(issued: Issued): void }) {
  return (
    <Button
      label="Create invite link"
      variant="quiet"
      disabled={busy}
      onPress={() =>
        void act(async () => {
          const { token } = await api.createInviteLink(bubble.id);
          onIssued({ email: null, token });
        })
      }
    />
  );
}

/** Who turned an invitation down, and why, for the hosts only. */
export function InviteReplies({ bubble }: { bubble: Bubble }) {
  if (bubble.inviteReplies.length === 0) return null;
  return (
    <View style={styles.list}>
      {bubble.inviteReplies.map((reply) => (
        <View key={reply.id} style={styles.row}>
          <View style={styles.rowText}>
            <Text style={styles.rowTitle}>{reply.name ?? 'Someone'} declined</Text>
            <Text style={styles.copy}>{reply.reason ?? 'No reason given.'}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

export function PendingInvitations({ bubble, busy, act }: { bubble: Bubble; busy: boolean; act: Act }) {
  if (bubble.invitations.length === 0) return null;
  return (
    <View style={styles.list}>
      {bubble.invitations.map((invitation) => (
        <View key={invitation.id} style={styles.row}>
          <View style={styles.rowText}>
            <Text style={styles.rowTitle}>{invitation.email ?? 'Invite link'}</Text>
            <Text style={styles.copy}>Expires {new Date(invitation.expiresAt).toLocaleDateString()}</Text>
          </View>
          <Button
            label="Revoke"
            variant="quiet"
            disabled={busy}
            onPress={() => act(() => api.revokeInvite(invitation.id))}
          />
        </View>
      ))}
    </View>
  );
}

export function ReferralReview({ bubble, busy, act, onIssued }: { bubble: Bubble; busy: boolean; act: Act; onIssued(issued: Issued): void }) {
  if (bubble.referrals.length === 0) return null;
  return (
    <View style={styles.list}>
      {bubble.referrals.map((referral) => (
        <View key={referral.id} style={styles.row}>
          <View style={styles.rowText}>
            <Text style={styles.rowTitle}>{referral.email}</Text>
            <Text style={styles.copy}>Referred by {referral.referredBy}</Text>
          </View>
          <Button
            label="Approve"
            variant="quiet"
            disabled={busy}
            onPress={() =>
              act(async () => {
                const result = await api.reviewReferral(referral.id, 'approve');
                if ('token' in result) onIssued({ email: referral.email, token: result.token });
              })
            }
          />
          <Button
            label="Decline"
            variant="quiet"
            disabled={busy}
            onPress={() => act(async () => void (await api.reviewReferral(referral.id, 'decline')))}
          />
        </View>
      ))}
    </View>
  );
}

export function ReferForm({ bubble, busy, act }: { bubble: Bubble; busy: boolean; act: Act }) {
  const [address, setAddress] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  async function submit() {
    const parsed = schemas.email.safeParse(address);
    if (!parsed.success) {
      setProblem(parsed.error.issues[0]?.message ?? 'Enter a valid email address.');
      return;
    }
    setProblem(null);
    setSent(null);
    const ok = await act(async () => void (await api.refer(bubble.id, parsed.data)));
    if (ok) {
      setSent(parsed.data);
      setAddress('');
    }
  }

  return (
    <View style={styles.stack}>
      <Field label="Refer someone by email" value={address} onChangeText={setAddress} onSubmitEditing={submit} {...emailProps} />
      {problem ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {problem}
        </Text>
      ) : null}
      {sent ? <Text style={styles.copy}>Sent to the hosts to review: {sent}</Text> : null}
      <Button label="Send referral" busy={busy} onPress={submit} />
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 12 },
  card: { backgroundColor: colors.wash, borderRadius: 16, gap: 8, padding: 16 },
  cardTitle: { color: colors.ink, fontSize: 18, fontWeight: '600' },
  copy: { color: colors.quiet, fontSize: 15, lineHeight: 21 },
  error: { color: '#b3261e', fontSize: 15 },
  list: { backgroundColor: '#fff', borderColor: colors.edge, borderRadius: 16, borderWidth: 1, overflow: 'hidden' },
  row: { alignItems: 'center', borderBottomColor: colors.edge, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', paddingLeft: 14 },
  rowText: { flex: 1, paddingVertical: 12 },
  rowTitle: { color: colors.ink, fontSize: 16, fontWeight: '600' },
});
