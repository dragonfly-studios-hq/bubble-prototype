import type { AcceptInviteInput, Account, ReceivedInvitation } from '@bubble/shared';

// An invitation opened from a link is accepted with its token. One found only by address is accepted by id.
export function acceptTarget(invitation: ReceivedInvitation, token: string | null): AcceptInviteInput {
  return invitation.fromLink && token ? { token } : { invitationId: invitation.id };
}

// A saved link that matches nothing usually means it was forwarded, expired or already used.
export function hasUnusableLink(account: Account, token: string | null): boolean {
  return token !== null && !account.invitations.some((invitation) => invitation.fromLink);
}

// The invitation that came from the opened link is shown first.
export function orderInvitations(invitations: ReceivedInvitation[]): ReceivedInvitation[] {
  return [...invitations].sort((a, b) => Number(Boolean(b.fromLink)) - Number(Boolean(a.fromLink)));
}

// Invitations not yet shown as cards, and not already handled in this run of the app.
export function freshInvitations(invitations: ReceivedInvitation[], seen: ReadonlySet<string>): ReceivedInvitation[] {
  return orderInvitations(invitations).filter((invitation) => !seen.has(invitation.id));
}

export const invitationCount = (count: number) => (count === 1 ? '1 invitation' : `${count} invitations`);
