import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { BubbleError, type Bubble, type BubbleActivity, type ReceivedInvitation } from '@bubble/shared';
import * as SecureStore from 'expo-secure-store';
import { Dimensions } from 'react-native';

import { InviteDeck } from '@/account/InviteDeck';
import { InviteLauncher } from '@/account/InviteLauncher';
import { freshInvitations } from '@/account/invitations';
import { markInvitationsSeen, markTourSeen, seenInvitations, tourSeen } from '@/account/seen';
import { cardOrder, memberLine } from '@/home/rules';
import { api } from '@/lib/supabase';
import { Tour } from '@/welcome/Tour';

jest.mock('expo-secure-store', () => {
  const store = new Map<string, string>();
  return {
    getItemAsync: jest.fn(async (key: string) => store.get(key) ?? null),
    setItemAsync: jest.fn(async (key: string, value: string) => void store.set(key, value)),
    __store: store,
  };
});
jest.mock('@/lib/supabase', () => ({ api: { acceptInvite: jest.fn() } }));
// eslint-disable-next-line @typescript-eslint/no-require-imports
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
const mockApi = jest.mocked(api);
const store = (SecureStore as unknown as { __store: Map<string, string> }).__store;

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
const mockRefresh = jest.fn();
const mockAccount: { invitations: ReceivedInvitation[] } = { invitations: [] };
jest.mock('@/account/AccountProvider', () => ({ useAccount: () => ({ account: mockAccount, linkToken: null, dismissLink: jest.fn(), refresh: mockRefresh }) }));
jest.mock('@/auth/AuthProvider', () => ({ useAuth: () => ({ session: { user: { id: 'u-me' } } }) }));

const look = { theme: 'lagoon', nameStyle: 'clean', grain: false, cover: null, photo: null, backdrop: null } as const;
const invitation = (id: string, name: string, over: Partial<ReceivedInvitation> = {}): ReceivedInvitation =>
  ({ id, bubbleName: name, invitedBy: 'Grace', expiresAt: '2030-01-01T00:00:00Z', fromLink: false, bubble: { id: `b-${id}`, name, look }, description: `${name} people`, members: 3, ...over }) as ReceivedInvitation;
const bubble = (id: string, members = 2): Bubble => ({ id, name: id, description: '', vibe: 'chill', look, role: 'member', invitations: [], inviteReplies: [], referrals: [], merge: null, members: Array.from({ length: members }, (_, i) => ({ userId: `u-${i}`, displayName: `P${i}`, role: 'member' })) }) as unknown as Bubble;
const news = (bubbleId: string, unread: number): BubbleActivity => ({ bubbleId, unread, last: null, chat: { unread: 0, last: null } }) as unknown as BubbleActivity;

beforeEach(() => {
  jest.clearAllMocks();
  store.clear();
  mockAccount.invitations = [];
});

describe('home bubble list', () => {
  it('counts members in plain words', () => {
    expect(memberLine(1)).toBe('1 member');
    expect(memberLine(4)).toBe('4 members');
  });

  it('puts pinned bubbles on top, then the ones with something new, then the rest', () => {
    const bubbles = [bubble('quiet'), bubble('busy'), bubble('pinned'), bubble('also-quiet')];
    const activity = new Map([['busy', news('busy', 3)]]);
    expect(cardOrder(bubbles, ['pinned'], activity).map((b) => b.id)).toEqual(['pinned', 'busy', 'also-quiet', 'quiet']);
  });
});

describe('what has been shown', () => {
  it('remembers per person which invitations were shown and whether the tour was', async () => {
    expect(await tourSeen('u-me')).toBe(false);
    await markTourSeen('u-me');
    expect(await tourSeen('u-me')).toBe(true);
    expect(await tourSeen('u-other')).toBe(false);
    await markInvitationsSeen('u-me', ['a']);
    await markInvitationsSeen('u-me', ['b', 'a']);
    expect([...(await seenInvitations('u-me'))].sort()).toEqual(['a', 'b']);
    expect((await seenInvitations('u-other')).size).toBe(0);
  });

  it('offers only the invitations that have not been shown', () => {
    const all = [invitation('a', 'Chess'), invitation('b', 'Books')];
    expect(freshInvitations(all, new Set(['a'])).map((i) => i.id)).toEqual(['b']);
    expect(freshInvitations(all, new Set(['a', 'b']))).toEqual([]);
  });
});

describe('InviteDeck', () => {
  it('joins the top card, writes it down, and hands back what was joined when the cards run out', async () => {
    mockApi.acceptInvite.mockResolvedValue({ bubbleId: 'b-a' } as Awaited<ReturnType<typeof api.acceptInvite>>);
    const done = jest.fn();
    render(<InviteDeck invitations={[invitation('a', 'Chess')]} onDone={done} />);
    expect(screen.getByText('Chess')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Join Chess' }));
    await waitFor(() => expect(done).toHaveBeenCalledWith(['b-a']));
    expect(mockApi.acceptInvite).toHaveBeenCalledWith({ invitationId: 'a' });
    expect(await seenInvitations('u-me')).toEqual(new Set(['a']));
  });

  it('skips to the next card and keeps the skipped one pending, but written down as shown', async () => {
    const done = jest.fn();
    render(<InviteDeck invitations={[invitation('a', 'Chess'), invitation('b', 'Books')]} onDone={done} />);
    expect(screen.getByText('1 of 2')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Skip for now' }));
    expect(await screen.findByText('2 of 2')).toBeTruthy();
    expect(mockApi.acceptInvite).not.toHaveBeenCalled();
    expect(await seenInvitations('u-me')).toEqual(new Set(['a']));
    expect(done).not.toHaveBeenCalled();
  });

  it('says why a card could not be joined, and moves on from one that has gone', async () => {
    mockApi.acceptInvite.mockRejectedValueOnce(new BubbleError('invitation_unavailable', 'That invitation has expired.'));
    render(<InviteDeck invitations={[invitation('a', 'Chess'), invitation('b', 'Books')]} onDone={jest.fn()} />);
    fireEvent.press(screen.getByRole('button', { name: 'Join Chess' }));
    expect(await screen.findByText('That invitation has expired.')).toBeTruthy();
    expect(await screen.findByText('2 of 2', undefined, { timeout: 3000 })).toBeTruthy();
  });

  it('keeps everything left as pending when you choose Later', async () => {
    const done = jest.fn();
    render(<InviteDeck invitations={[invitation('a', 'Chess'), invitation('b', 'Books')]} onDone={done} />);
    fireEvent.press(screen.getByRole('button', { name: 'Decide later' }));
    await waitFor(() => expect(done).toHaveBeenCalledWith([]));
    expect(mockApi.acceptInvite).not.toHaveBeenCalled();
    expect(await seenInvitations('u-me')).toEqual(new Set(['a', 'b']));
  });
});

describe('InviteLauncher', () => {
  it('opens the cards for invitations not shown before, and not again for ones that were', async () => {
    mockAccount.invitations = [invitation('a', 'Chess'), invitation('b', 'Books')];
    await markInvitationsSeen('u-me', ['a']);
    render(<InviteLauncher userId="u-me" />);
    await waitFor(() => expect(mockPush).toHaveBeenCalledTimes(1));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/invite-cards', params: { ids: 'b' } });
  });

  it('stays quiet when everything waiting has been shown', async () => {
    mockAccount.invitations = [invitation('a', 'Chess')];
    await markInvitationsSeen('u-me', ['a']);
    render(<InviteLauncher userId="u-me" />);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 600));
    });
    expect(mockPush).not.toHaveBeenCalled();
  });
});

describe('Tour', () => {
  it('goes through the five pages and finishes on the last', () => {
    const done = jest.fn();
    render(<Tour onDone={done} />);
    expect(screen.getByText('Your people, your bubble')).toBeTruthy();
    for (let i = 0; i < 4; i += 1) {
      expect(screen.getByRole('button', { name: 'Next' })).toBeTruthy();
      fireEvent.press(screen.getByRole('button', { name: 'Next' }));
      fireEvent(screen.getByTestId('tour'), 'momentumScrollEnd', { nativeEvent: { contentOffset: { x: (i + 1) * Dimensions.get('window').width } } });
    }
    expect(screen.getByText('Relive the memories')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Skip the tour' })).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: 'Let’s go' }));
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('can be skipped from any page', () => {
    const done = jest.fn();
    render(<Tour onDone={done} />);
    fireEvent.press(screen.getByRole('button', { name: 'Skip the tour' }));
    expect(done).toHaveBeenCalledTimes(1);
  });
});
