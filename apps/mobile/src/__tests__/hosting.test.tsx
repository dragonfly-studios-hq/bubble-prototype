import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { ActionSheetIOS, Alert } from 'react-native';
import { BubbleError, type EventDetail, type House, type Notification } from '@bubble/shared';

import EventScreen from '@/app/(signed-in)/event/[eventId]';
import IntroduceFirst from '@/app/(signed-in)/introduce/index';
import Introduce from '@/app/(signed-in)/introduce/[userId]';
import { HostedNights } from '@/hosting/HostedNights';
import { canThank, eyebrow, guestsOf, lengthLabel, listNames, nightStatus, opensLabel } from '@/hosting/rules';
import { IntroCard } from '@/introductions/IntroCard';
import { IntroductionRow } from '@/introductions/IntroductionRow';
import { api } from '@/lib/supabase';
import { describeNotification, pushDestination } from '@/notifications/rules';

jest.mock('@/lib/supabase', () => ({
  api: Object.fromEntries(
    ['getEvent', 'setRsvp', 'openDoor', 'lastCall', 'arrive', 'thankHost', 'report', 'sayToGuests', 'setCohost', 'addHouseNeed', 'claimHouseNeed', 'removeHouseNeed', 'setGuestNote', 'listHosted', 'listContacts', 'listIntroductionCandidates', 'introduce', 'respondToIntroduction'].map((name) => [name, jest.fn()]),
  ),
  media: { signedUrls: jest.fn() },
}));
jest.mock('@/media/pick', () => ({ pickFiles: jest.fn() }));
let mockParams: Record<string, string> = {};
const mockPush = jest.fn();
const mockDismissTo = jest.fn();
const mockDismiss = jest.fn();
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    useRouter: () => ({ push: (...args: unknown[]) => mockPush(...args), dismissTo: (...args: unknown[]) => mockDismissTo(...args), dismiss: (...args: unknown[]) => mockDismiss(...args) }),
    useLocalSearchParams: () => mockParams,
    useFocusEffect: (callback: () => void) => useEffect(callback, [callback]),
    Stack: { Screen: () => null },
    Redirect: () => null,
  };
});
jest.mock('expo-crypto', () => ({ randomUUID: () => '00000000-0000-4000-8000-000000000001' }));
jest.mock('@/auth/AuthProvider', () => ({ useAuth: () => ({ session: { user: { id: 'me' } } }) }));
jest.mock('@/live/LiveProvider', () => ({ useLive: () => undefined }));
const mockLook = { theme: null, nameStyle: 'clean', grain: true, cover: null, photo: null, backdrop: null };
const mockMembers = [{ userId: 'me', displayName: 'Ada', role: 'member' }, { userId: 'ana', displayName: 'Ana', role: 'admin' }, { userId: 'dev', displayName: 'Dev', role: 'member' }];
jest.mock('@/account/AccountProvider', () => ({
  useAccount: () => ({ account: { bubbles: [{ id: 'b-1', name: 'Supper', role: 'member', members: mockMembers, look: mockLook }] }, refresh: jest.fn() }),
}));

const mockApi = jest.mocked(api);
const HOUR = 3_600_000;
const soon = (ms: number) => new Date(Date.now() + ms).toISOString();
const dev = { userId: 'dev', displayName: 'Dev' };
const me = { userId: 'me', displayName: 'Ada' };

const house = (overrides: Partial<House> = {}): House => ({ opensFrom: soon(HOUR), openedAt: null, words: null, cohosts: [], needs: [], inside: [], myNote: null, guestNotes: null, thanks: [], ...overrides });
const night = (overrides: Partial<EventDetail> = {}): EventDetail => ({
  id: 'e-1', bubbleId: 'b-1', title: 'Dinner', status: 'confirmed', startsAt: soon(4 * HOUR), timeZone: 'UTC', localDate: '2030-03-02', localTime: '18:30',
  durationMinutes: 120, locationKind: 'in_person', place: 'Ana’s', placeOpen: false, organizerId: 'ana', organizerName: 'Ana', series: null, myResponse: null,
  counts: { yes: 0, maybe: 0, no: 0 }, phase: 'planned', hosting: false, note: '', link: null, version: 1, createdAt: soon(0), editedAt: null,
  reminderMinutes: null, responses: [], polls: [], attachments: [], house: house(), ...overrides,
});
const hosting = (overrides: Partial<EventDetail> = {}) => night({ hosting: true, organizerId: 'me', organizerName: 'Ada', house: house({ guestNotes: [] }), ...overrides });

const button = (name: string | RegExp) => screen.findByRole('button', { name });
const answerPrompt = (text: string) => jest.spyOn(Alert, 'prompt').mockImplementation((_t, _m, buttons) => (buttons as { onPress?(text: string): void }[])[1]!.onPress!(text));

beforeEach(() => {
  jest.restoreAllMocks();
  jest.clearAllMocks();
  mockParams = { eventId: 'e-1' };
});

describe('hosting rules', () => {
  it('names people the way you would say them', () => {
    expect([listNames([]), listNames(['Ana']), listNames(['Ana', 'Dev']), listNames(['Ana', 'Dev', 'Zoe'])]).toEqual(['', 'Ana', 'Ana and Dev', 'Ana, Dev and Zoe']);
    expect([45, 60, 90, 120, 100].map(lengthLabel)).toEqual(['45 minutes', 'About 1 hour', 'About 1.5 hours', 'About 2 hours', 'About 1.7 hours']);
  });

  it('leaves hosts out of their own guest count', () => {
    const event = night({ house: house({ cohosts: [dev] }), responses: [{ userId: 'ana', name: 'Ana', response: 'yes' }, { userId: 'dev', name: 'Dev', response: 'yes' }, { userId: 'me', name: 'Ada', response: 'maybe' }] });
    expect(guestsOf(event)).toEqual({ coming: [], deciding: [me], missing: [] });
  });

  it('says whose night it is', () => {
    expect(eyebrow(night())).toBe('Ana, your host');
    expect(eyebrow(night({ house: house({ cohosts: [dev] }) }))).toBe('Ana and Dev, your hosts');
    expect(eyebrow(hosting())).toBe('You’re hosting');
    expect(eyebrow(night({ phase: 'open' }))).toBe('The door’s open');
    expect(eyebrow(night({ phase: 'over' }))).toBe('Hosted by Ana');
    expect(eyebrow(night({ status: 'cancelled', phase: null, house: null }))).toBe('Cancelled');
    expect([nightStatus(night()), nightStatus(hosting()), nightStatus(night({ phase: 'open' }))]).toEqual([null, 'You’re hosting', 'The door’s open']);
  });

  it('says when the door can be opened, with the day only when it isn’t today', () => {
    const now = new Date(2030, 2, 2, 12).getTime();
    expect(opensLabel(house({ opensFrom: new Date(2030, 2, 2, 16, 30).toISOString() }), now, Intl.DateTimeFormat().resolvedOptions().timeZone)).toBe('from 4:30 PM');
    expect(opensLabel(house({ opensFrom: '2030-03-05T16:30:00Z' }), now, 'UTC')).toBe('from Tue, Mar 5, 4:30 PM');
  });

  it('lets people who came thank the host, once it’s over', () => {
    expect(canThank(night({ myResponse: 'yes' }), 'me')).toBe(false);
    expect(canThank(night({ phase: 'over', myResponse: 'yes' }), 'me')).toBe(true);
    expect(canThank(night({ phase: 'over', house: house({ inside: [me] }) }), 'me')).toBe(true);
    expect(canThank(night({ phase: 'over' }), 'me')).toBe(false);
    expect(canThank(hosting({ phase: 'over', myResponse: 'yes' }), 'me')).toBe(false);
  });
});

describe('being a guest', () => {
  it('shows the host’s words and none of the host’s tools', async () => {
    mockApi.getEvent.mockResolvedValue(night({ house: house({ words: { text: 'Shoes off', by: { userId: 'ana', displayName: 'Ana' }, at: soon(0) } }) }));
    render(<EventScreen />);
    expect(await screen.findByText('“Shoes off”')).toBeTruthy();
    expect(screen.queryByText('Only you can')).toBeNull();
    expect(screen.queryByText('Bring something?')).toBeNull();
    expect(screen.queryByRole('button', { name: 'I’m here' })).toBeNull();
    expect(screen.queryByRole('button', { name: /should know/ })).toBeNull();
  });

  it('takes something the house needs, hands it back, and leaves the rest alone', async () => {
    const needs = [{ id: 'n-1', title: 'Ice', claimedBy: null }, { id: 'n-2', title: 'Chairs', claimedBy: dev }];
    mockApi.getEvent.mockResolvedValue(night({ house: house({ needs }) }));
    mockApi.claimHouseNeed.mockResolvedValue(night({ house: house({ needs: [{ ...needs[0]!, claimedBy: me }, needs[1]!] }) }));
    render(<EventScreen />);
    expect(await screen.findByText('Dev’s got it')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'I’ve got Chairs' })).toBeNull();
    fireEvent.press(await button('I’ve got Ice'));
    fireEvent.press(await button('Hand back Ice'));
    await waitFor(() => expect(mockApi.claimHouseNeed.mock.calls).toEqual([['n-1', true], ['n-1', false]]));
  });

  it('can report the host’s words, a request and a thank-you, but never your own', async () => {
    const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation((_options, callback) => callback(0));
    mockApi.report.mockResolvedValue({ id: 'r-1', status: 'received' });
    const send = async (name: string, heading: string) => {
      fireEvent.press(await button(name));
      expect(sheet.mock.calls.at(-1)![0].options).toEqual(['Report', 'Cancel']);
      expect(await screen.findByText(heading)).toBeTruthy();
      fireEvent.press(screen.getByRole('radio', { name: 'Spam' }));
      fireEvent.press(screen.getByRole('button', { name: 'Send report' }));
      fireEvent.press(await button('Done'));
      return mockApi.report.mock.calls.at(-1)![0];
    };
    const words = { text: 'Shoes off', by: { userId: 'ana', displayName: 'Ana' }, at: soon(0) };
    mockApi.getEvent.mockResolvedValue(night({ house: house({ words, needs: [{ id: 'n-1', title: 'Ice', claimedBy: null }] }) }));
    const { unmount } = render(<EventScreen />);
    expect(await send('Options for Ana’s note', 'Report this host’s note')).toEqual({ words: 'words', id: 'e-1' });
    expect(await send('Options', 'Report this get-together')).toEqual({ words: 'event', id: 'e-1' });
    expect(await send('Ice, Nobody yet', 'Report this request')).toEqual({ words: 'need', id: 'n-1' });
    unmount();
    const picture = (id: string, ownerId: string) => ({ id, ownerId, path: `b-1/${id}`, contentType: 'image/jpeg', width: 4, height: 3, durationMs: null }) as unknown as EventDetail['attachments'][number];
    mockApi.getEvent.mockResolvedValue(night({ phase: 'over', attachments: [picture('p-1', 'me'), picture('p-2', 'dev')], house: house({ thanks: [{ ...me, note: 'Lovely' }, { ...dev, note: 'Rude' }] }) }));
    const over = render(<EventScreen />);
    expect(await send('Options for Dev’s thank-you', 'Report this thank-you note')).toEqual({ words: 'thanks', id: 'e-1', authorId: 'dev' });
    expect(screen.queryByRole('button', { name: 'Options for Ada’s thank-you' })).toBeNull();
    // By then the photos are in the album, which has its own way to report one. Before the night they are still here.
    expect(screen.getByRole('button', { name: /^Dinner.*2 photos from 2 people\. Open the album$/ })).toBeTruthy();
    over.unmount();
    mockApi.getEvent.mockResolvedValue(night({ attachments: [picture('p-1', 'me'), picture('p-2', 'dev')] }));
    render(<EventScreen />);
    await screen.findByRole('button', { name: 'Photo 1 of 2. Open' });
    const before = sheet.mock.calls.length;
    fireEvent(screen.getByRole('button', { name: 'Photo 1 of 2. Open' }), 'longPress');
    expect(sheet.mock.calls).toHaveLength(before);
    fireEvent(screen.getByRole('button', { name: 'Photo 2 of 2. Open' }), 'longPress');
    expect(await screen.findByText('Report this picture')).toBeTruthy();
  });

  it('tells only the host about an allergy', async () => {
    mockApi.getEvent.mockResolvedValue(night({ myResponse: 'yes' }));
    mockApi.setGuestNote.mockResolvedValue(night({ myResponse: 'yes', house: house({ myNote: 'No peanuts' }) }));
    answerPrompt('No peanuts');
    render(<EventScreen />);
    fireEvent.press(await button('Anything Ana should know?'));
    expect(await screen.findByText('You told Ana: No peanuts')).toBeTruthy();
    expect(mockApi.setGuestNote).toHaveBeenCalledWith('e-1', 'No peanuts');
  });

  it('says I’m here once the door is open, and can take it back', async () => {
    mockApi.getEvent.mockResolvedValue(night({ phase: 'open' }));
    mockApi.arrive.mockResolvedValueOnce(night({ phase: 'open', house: house({ inside: [me] }) })).mockResolvedValueOnce(night({ phase: 'open' }));
    render(<EventScreen />);
    fireEvent.press(await button('I’m here'));
    expect(await screen.findByText('You’re in. Ana knows.')).toBeTruthy();
    expect(screen.getByText('Already inside')).toBeTruthy();
    fireEvent.press(await button('I’m not here yet'));
    expect(await button('I’m here')).toBeTruthy();
    expect(mockApi.arrive.mock.calls).toEqual([['e-1', true], ['e-1', false]]);
  });

  it('thanks the host the morning after', async () => {
    mockApi.getEvent.mockResolvedValue(night({ phase: 'over', myResponse: 'yes' }));
    mockApi.thankHost.mockResolvedValue(night({ phase: 'over', myResponse: 'yes', house: house({ thanks: [{ ...me, note: 'Best night' }] }) }));
    answerPrompt('Best night');
    render(<EventScreen />);
    expect(await screen.findByText('The morning after')).toBeTruthy();
    fireEvent.press(await button('Thank the host'));
    expect(await button('Change your thank-you')).toBeTruthy();
    expect(screen.getByText(/Best night/)).toBeTruthy();
    expect(screen.queryByRole('radio')).toBeNull();
  });
});

describe('being the host', () => {
  it('shows who to expect and what they told you, and never asks if you’re coming', async () => {
    mockApi.getEvent.mockResolvedValue(hosting({ responses: [{ userId: 'dev', name: 'Dev', response: 'yes' }], house: house({ guestNotes: [{ ...dev, note: 'No peanuts' }] }) }));
    render(<EventScreen />);
    expect(await screen.findByLabelText('1 coming')).toBeTruthy();
    expect(screen.getByText(/No peanuts/)).toBeTruthy();
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.getByText(/You can open the door from/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Open the door' })).toBeNull();
  });

  it('opens the door when it’s time, then calls it a night', async () => {
    mockApi.getEvent.mockResolvedValue(hosting({ house: house({ opensFrom: soon(-1000), guestNotes: [] }) }));
    mockApi.openDoor.mockResolvedValue(hosting({ phase: 'open', house: house({ inside: [dev], guestNotes: [] }) }));
    mockApi.lastCall.mockResolvedValue(hosting({ phase: 'over' }));
    jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => buttons?.[1]?.onPress?.());
    render(<EventScreen />);
    fireEvent.press(await button('Open the door'));
    expect(await screen.findByLabelText('1 inside')).toBeTruthy();
    fireEvent.press(await button('Last call'));
    expect(await screen.findByText('You hosted')).toBeTruthy();
    expect(screen.queryByText('Only you can')).toBeNull();
  });

  it('says something, asks for something and shares the keys', async () => {
    mockApi.getEvent.mockResolvedValue(hosting());
    for (const call of [mockApi.sayToGuests, mockApi.addHouseNeed, mockApi.setCohost]) call.mockResolvedValue(hosting());
    render(<EventScreen />);
    const prompt = answerPrompt('Coats upstairs');
    fireEvent.press(await button(/Say something/));
    await waitFor(() => expect(mockApi.sayToGuests).toHaveBeenCalledWith('e-1', 'Coats upstairs'));
    prompt.mockImplementation((_t, _m, buttons) => (buttons as { onPress?(text: string): void }[])[1]!.onPress!('   '));
    fireEvent.press(await button(/Say something/));
    expect(mockApi.sayToGuests).toHaveBeenCalledTimes(1);
    answerPrompt('Ice');
    fireEvent.press(screen.getByText('Ask for ice, chairs, a playlist…'));
    await waitFor(() => expect(mockApi.addHouseNeed).toHaveBeenCalledWith('e-1', 'Ice', expect.any(String)));
    jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation((options, done) => done(options.options.indexOf('Dev')));
    fireEvent.press(await button(/Share the keys/));
    await waitFor(() => expect(mockApi.setCohost).toHaveBeenCalledWith('e-1', 'dev', true));
  });

  it('keeps the keys with whoever planned it', async () => {
    mockApi.getEvent.mockResolvedValue(night({ hosting: true, house: house({ cohosts: [me], guestNotes: [] }) }));
    render(<EventScreen />);
    expect(await screen.findByText('Only you can')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Share the keys/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Manage' })).toBeNull();
  });

  it('keeps hosted nights on your own page, and shows nothing before the first', async () => {
    mockApi.listHosted.mockResolvedValueOnce({ nights: 0, thanks: 0, items: [] });
    const first = render(<HostedNights />);
    await act(async () => undefined);
    expect(screen.queryByText('Nights you’ve hosted')).toBeNull();
    first.unmount();
    mockApi.listHosted.mockResolvedValueOnce({ nights: 2, thanks: 1, items: [{ id: 'e-9', title: 'Dinner', bubbleId: 'b-1', localDate: '2030-03-02', guests: 4, thanks: 1 }] });
    render(<HostedNights />);
    expect(await screen.findByText('Nights you’ve hosted')).toBeTruthy();
    expect(screen.getByText('Sat, Mar 2 · 4 guests')).toBeTruthy();
  });
});

describe('introductions', () => {
  const contact = (userId: string, displayName: string) => ({ userId, displayName, bubbles: ['Supper'], blockedByMe: false });

  it('starts with one person, keeping to the guests when it comes from a get-together', async () => {
    mockParams = { among: 'dev,zoe' };
    mockApi.listContacts.mockResolvedValue([contact('ana', 'Ana'), contact('dev', 'Dev'), contact('zoe', 'Zoe')]);
    render(<IntroduceFirst />);
    fireEvent.press(await button('Dev, Supper'));
    expect(screen.queryByText('Ana')).toBeNull();
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/introduce/[userId]', params: { userId: 'dev', name: 'Dev', among: 'dev,zoe' } });
  });

  it('asks why before it sends anything', async () => {
    mockParams = { userId: 'dev', name: 'Dev' };
    mockApi.listIntroductionCandidates.mockResolvedValue([{ userId: 'fay', displayName: 'Fay', together: false }, { userId: 'zoe', displayName: 'Zoe', together: true }]);
    mockApi.introduce.mockRejectedValueOnce(new BubbleError('network', 'Could not reach bubbled.')).mockResolvedValue({ id: null, status: 'pending' });
    render(<Introduce />);
    expect(await screen.findByText('Already in a bubble together')).toBeTruthy();
    fireEvent.press(await button('Introduce Dev to Fay'));
    expect(screen.getByText('Dev, meet Fay')).toBeTruthy();
    fireEvent.press(await button('Introduce them'));
    expect(mockApi.introduce).not.toHaveBeenCalled();
    fireEvent.changeText(screen.getByLabelText('Why should they meet?'), 'You both sail');
    fireEvent.press(await button('Introduce them'));
    expect(await screen.findByText('Could not reach bubbled.')).toBeTruthy();
    fireEvent.press(await button('Introduce them'));
    expect(await screen.findByText('Now it’s up to them')).toBeTruthy();
    expect(mockApi.introduce).toHaveBeenLastCalledWith('dev', 'fay', 'You both sail');
    fireEvent.press(await button('Done'));
    expect(mockDismissTo).toHaveBeenCalledWith('/');
  });

  it('goes back to the get-together it started from, and offers only its guests', async () => {
    mockParams = { userId: 'dev', name: 'Dev', among: 'dev,zoe' };
    mockApi.listIntroductionCandidates.mockResolvedValue([{ userId: 'fay', displayName: 'Fay', together: false }, { userId: 'zoe', displayName: 'Zoe', together: true }]);
    mockApi.introduce.mockResolvedValue({ id: null, status: 'pending' });
    render(<Introduce />);
    fireEvent.press(await button(/Introduce Dev to Zoe/));
    expect(screen.queryByText('Fay')).toBeNull();
    fireEvent.changeText(screen.getByLabelText('Why should they meet?'), 'You both sail');
    fireEvent.press(await button('Introduce them'));
    fireEvent.press(await button('Done'));
    expect(mockDismiss).toHaveBeenCalledWith(2);
    expect(mockDismissTo).not.toHaveBeenCalled();
  });

  it('opens the conversation on the second yes, and only then', async () => {
    const intro = { id: 'i-1', createdAt: soon(0), expiresAt: soon(HOUR), introducedBy: { userId: 'ana', displayName: 'Ana' }, person: dev, why: 'You both sail' };
    mockApi.respondToIntroduction.mockResolvedValueOnce({ id: 'i-1', status: 'pending', connected: false }).mockResolvedValueOnce({ id: 'i-1', status: 'connected', connected: true });
    render(<IntroductionRow introduction={intro} onAnswered={jest.fn()} />);
    expect(screen.getByText('“You both sail”')).toBeTruthy();
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Accept introduction to Dev' })));
    expect(mockPush).not.toHaveBeenCalled();
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Accept introduction to Dev' })));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/messages/[userId]', params: { userId: 'dev' } });
  });

  it('begins the conversation with the introducer’s words', () => {
    render(<IntroCard name="Dev" introduction={{ by: { userId: 'ana', displayName: 'Ana' }, why: 'You both sail', at: soon(0) }} />);
    expect(screen.getByText('Meet Dev')).toBeTruthy();
    expect(screen.getByText('“You both sail”')).toBeTruthy();
    expect(screen.getByText('Ana introduced you, and left you two to it.')).toBeTruthy();
  });
});

describe('alerts', () => {
  const alert = (kind: Notification['kind'], overrides: Partial<Notification> = {}): Notification => ({
    id: 'x', kind, createdAt: soon(0), readAt: null, detail: null, postId: null, replyId: null, threadId: null, invitationId: null,
    actor: { userId: 'dev', displayName: 'Dev' }, bubble: { id: 'b-1', name: 'Supper' }, event: { id: 'e-1', title: 'Dinner', startsAt: null, timeZone: 'UTC' }, ...overrides,
  });

  it('says what happened and leads to it', () => {
    const night = { pathname: '/event/[eventId]', params: { eventId: 'e-1' } };
    expect(describeNotification(alert('door_open'))).toEqual({ title: 'Dev’s door is open', detail: 'Dinner', href: night });
    expect(describeNotification(alert('arrived'))).toEqual({ title: 'Dev is here', detail: 'Dinner', href: night });
    expect(describeNotification(alert('thanks')).title).toBe('Dev says thank you');
    expect(describeNotification(alert('matched', { detail: 'Fay' })).title).toBe('Dev and Fay both said yes');
    expect(describeNotification(alert('connected')).href).toEqual({ pathname: '/messages/[userId]', params: { userId: 'dev' } });
    expect(pushDestination({ kind: 'door_open', eventId: 'e-1' })).toEqual(night);
    expect(pushDestination({ kind: 'door_open' })).toBe('/notifications');
    expect(pushDestination({ kind: 'introduction' })).toBe('/');
  });
});
