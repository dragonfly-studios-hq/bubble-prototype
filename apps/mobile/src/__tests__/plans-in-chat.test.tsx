import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { Bubble, ChatMessage, EventSummary } from '@bubble/shared';
import { ActionSheetIOS } from 'react-native';

import { MessageActions } from '@/chat/MessageActions';
import { PlanCard } from '@/chat/PlanCard';
import { chatSummary } from '@/chat/rules';
import { isSwipeLeft, OPEN_AT, swipeOpens } from '@/chat/SwipeToThread';
import { reactionChips } from '@/chat/words';
import { readPlan, titleIdeas } from '@/events/read';
import { api } from '@/lib/supabase';
import { themeOf } from '@/looks/looks';
import { sourceQuote } from '@/messages/rules';

const mockPush = jest.fn();
jest.mock('@/lib/supabase', () => ({ api: { setRsvp: jest.fn() }, media: { signedUrls: jest.fn().mockResolvedValue({}) } }));
jest.mock('@/media/pick', () => ({ pickFiles: jest.fn() }));
jest.mock('expo-router', () => ({ useRouter: () => ({ push: (...args: unknown[]) => mockPush(...args) }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('expo-crypto', () => ({ randomUUID: () => '00000000-0000-4000-8000-000000000001' }));
jest.mock('@/account/AccountProvider', () => ({ useAccount: () => ({ account: { bubbles: [] } }) }));

const mockApi = jest.mocked(api);
const look = { theme: null, nameStyle: 'clean', grain: true, cover: null, photo: null, backdrop: null } as const;
const bubble: Bubble = { id: 'b-1', name: 'Supper', description: '', vibe: 'chill', look, role: 'member', invitations: [], inviteReplies: [], referrals: [], merge: null, members: [] };
const plan = (over: Partial<EventSummary> = {}): EventSummary => ({
  id: 'e-1', bubbleId: 'b-1', title: 'Dinner at Lucali', status: 'confirmed', startsAt: '2040-01-07T03:00:00Z', timeZone: 'America/Los_Angeles', localDate: '2040-01-06', localTime: '19:00', durationMinutes: 120, locationKind: 'in_person', place: 'Lucali', placeOpen: false, placeLat: null, placeLng: null, organizerId: 'dev', organizerName: 'Dev', postId: null, cover: null, series: null, phase: null, hosting: false, myResponse: null, counts: { yes: 0, maybe: 0, no: 0 }, ...over,
});
const message = (over: Partial<ChatMessage> = {}): ChatMessage => ({
  id: 'm-1', bubbleId: 'b-1', seq: 1, senderId: 'dev', senderName: 'Dev', body: 'Dinner at Lucali', createdAt: '2030-01-01T00:00:00Z', replyTo: null, threadId: null, thread: null, reactions: [], lore: false, bet: null, update: null, plan: plan(), attachments: [], ...over,
});
const onChange = jest.fn();
const card = (over: Partial<EventSummary> = {}) => (
  <PlanCard message={{ ...message(), plan: plan(over) }} name="Dev" onChange={onChange} onHold={jest.fn()} onStale={jest.fn()} theme={themeOf('b-1', look)} />
);

beforeEach(() => jest.clearAllMocks());

describe('a plan in the chat', () => {
  it('is answered in one tap and opens the plan', async () => {
    mockApi.setRsvp.mockResolvedValue({ ...plan(), myResponse: 'yes', counts: { yes: 1, maybe: 0, no: 0 } } as never);
    render(card());
    fireEvent.press(screen.getByRole('button', { name: 'I’m in for Dinner at Lucali' }));
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ plan: expect.objectContaining({ myResponse: 'yes', counts: { yes: 1, maybe: 0, no: 0 } }) })));
    expect(mockApi.setRsvp).toHaveBeenCalledWith('e-1', 'yes');
    fireEvent.press(screen.getByRole('button', { name: /^Dev planned Dinner at Lucali/ }));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/event/[eventId]', params: { eventId: 'e-1' } });
  });

  it('offers maybe and no behind Not sure, and shows where you stand', async () => {
    const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation((_, pick) => pick(1));
    mockApi.setRsvp.mockResolvedValue({ ...plan(), myResponse: 'maybe' } as never);
    const { rerender } = render(card());
    fireEvent.press(screen.getByRole('button', { name: 'Not sure about Dinner at Lucali' }));
    await waitFor(() => expect(mockApi.setRsvp).toHaveBeenCalledWith('e-1', 'maybe'));
    sheet.mockRestore();
    rerender(card({ myResponse: 'yes', counts: { yes: 3, maybe: 0, no: 0 } }));
    expect(screen.getByText('You’re going')).toBeOnTheScreen();
    expect(screen.getByText('3 going')).toBeOnTheScreen();
  });

  it('shows how many replies it has and opens the thread from inside the card', () => {
    const onThread = jest.fn();
    const { rerender } = render(<PlanCard message={{ ...message(), plan: plan() }} name="Dev" onChange={onChange} onHold={jest.fn()} onStale={jest.fn()} onThread={onThread} replies={3} theme={themeOf('b-1', look)} />);
    fireEvent.press(screen.getByRole('button', { name: '3 replies. Open the thread' }));
    expect(onThread).toHaveBeenCalledTimes(1);
    rerender(<PlanCard message={{ ...message(), plan: plan() }} name="Dev" onChange={onChange} onHold={jest.fn()} onStale={jest.fn()} onThread={onThread} theme={themeOf('b-1', look)} />);
    expect(screen.getByRole('button', { name: 'Reply in a thread' })).toBeOnTheScreen();
    rerender(card());
    expect(screen.queryByRole('button', { name: /thread/i })).toBeNull();
  });

  it('asks for a vote, or says it is off', () => {
    const { rerender } = render(card({ status: 'proposed', startsAt: null, localDate: null }));
    fireEvent.press(screen.getByRole('button', { name: 'Vote on a date for Dinner at Lucali' }));
    expect(mockPush).toHaveBeenCalled();
    rerender(card({ status: 'cancelled' }));
    expect(screen.getByText('Called off')).toBeOnTheScreen();
    expect(screen.queryByText('I’m in')).toBeNull();
    expect(chatSummary(message())).toBe('Plan: Dinner at Lucali');
  });
});

describe('swiping a card', () => {
  it('only counts a clear pull to the left, far enough, so scrolling is left alone', () => {
    expect(isSwipeLeft(-30, 4)).toBe(true);
    expect(isSwipeLeft(-30, 20)).toBe(false);
    expect(isSwipeLeft(30, 0)).toBe(false);
    expect(isSwipeLeft(-6, 0)).toBe(false);
    expect(swipeOpens(-OPEN_AT)).toBe(true);
    expect(swipeOpens(-OPEN_AT + 1)).toBe(false);
  });

  it('puts emoji before words and leaves out what nobody used', () => {
    const chips = reactionChips([
      { reaction: 'iconic', count: 1, mine: false },
      { reaction: 'wtf', count: 3, mine: true },
      { reaction: 'laugh', count: 2, mine: false },
      { reaction: 'ty', count: 0, mine: false },
    ]);
    expect(chips.map((c) => c.key)).toEqual(['laugh', 'wtf', 'iconic']);
    expect(chips.map((c) => c.word !== null)).toEqual([false, true, true]);
  });
});

describe('holding a message', () => {
  const actions = (menu: ChatMessage) => ({ problem: null, menu, setMenu: jest.fn(), react: jest.fn(), confirmDelete: jest.fn() });
  const show = (menu: ChatMessage, userId: string) => <MessageActions actions={actions(menu)} bubble={bubble} onThread={jest.fn()} userId={userId} />;

  it('lets you react, reply or reply privately to somebody else', () => {
    const update = { postId: 'p-1', type: 'read' as const, title: 'Dune', body: '', rating: 5, attachments: [] };
    render(show(message({ plan: null, update }), 'u-me'));
    expect(screen.getByRole('button', { name: 'React with Love' })).toBeOnTheScreen();
    expect(screen.getByText('Reply in a thread')).toBeOnTheScreen();
    for (const gone of ['Share to other bubbles', 'Make it Lore', 'Put it on the List', 'Delete for everyone']) expect(screen.queryByText(gone)).toBeNull();
    fireEvent.press(screen.getByText('Reply privately'));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/messages/[userId]', params: { userId: 'dev', chatId: 'm-1', about: 'Dev’s card' } });
  });

  it('has no private reply to yourself', () => {
    render(show(message({ plan: null }), 'dev'));
    expect(screen.queryByText('Reply privately')).toBeNull();
  });

  it('quotes the message in the private chat', () => {
    expect(sourceQuote({ kind: 'chat', available: true, postId: null, replyId: null, bubbleId: 'b-1', bubbleName: 'Supper', authorName: 'Dev', excerpt: 'who has my pan' })).toEqual({ heading: 'Replying to Dev’s message in Supper', excerpt: 'who has my pan' });
  });
});

describe('reading a plan', () => {
  // A Wednesday.
  const today = '2030-01-02';
  it.each([
    ['Brunch at Tartine, Saturday around 11', ['2030-01-05'], '11:00', ['Tartine']],
    ['dinner tonight at 7:30 at lucali with everyone', ['2030-01-02'], '19:30', ['Lucali']],
    ['drinks at The Alembic on friday or saturday 8pm', ['2030-01-04', '2030-01-05'], '20:00', ['The Alembic']],
    ['Climbing next friday at 6', ['2030-01-11'], '18:00', []],
    ['Birthday on Saturday, January 12th at noon', ['2030-01-12'], '12:00', []],
    ['Brunch at Tartine, Saturday the 5th or 12th around 11. Bring a friend!', ['2030-01-05', '2030-01-12'], '11:00', ['Tartine']],
    ['Sam’s 30th birthday on Friday', ['2030-01-04'], null, []],
    ['picnic 1st of march', ['2030-03-01'], null, []],
    ['breakfast tomorrow at 9 at my place', ['2030-01-03'], '09:00', ['My place']],
  ])('%s', (text, dates, time, places) => {
    const read = readPlan(text, today);
    expect(read.dates.map((d) => d.date)).toEqual(dates);
    if (dates.length > 0) expect(read.dates[0]!.time).toBe(time);
    expect(read.places).toEqual(places);
  });

  it('finds nothing in an ordinary sentence', () => {
    expect(readPlan('we should hang out more, at least once', today)).toMatchObject({ dates: [], places: [] });
  });

  it.each([
    ['br', []],
    ['Brunch at Tartine, Saturday around 11', ['Brunch at Tartine', 'Saturday brunch', 'Slow morning']],
    ['dinner tonight', ['Dinner tonight', 'Come hungry', 'Dinner']],
    ['Mira’s birthday on friday', ['Mira’s birthday', 'Friday birthday', 'Cake is involved']],
    ['who wants to go axe throwing on friday', ['Axe throwing']],
    ['breakfast at my place', ['Breakfast at my place', 'Early table', 'Breakfast']],
  ])('titles for “%s”', (text, ideas) => {
    expect(titleIdeas(text)).toEqual(ideas);
  });
});
