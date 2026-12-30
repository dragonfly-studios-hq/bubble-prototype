import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { FizzCard } from '@bubble/shared';

import { FizzCards, useFizzCards } from '@/front/FizzCards';
import { api } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ api: { listBubbleCards: jest.fn(), setChatReaction: jest.fn() } }));
const mockRouter = { push: jest.fn() };
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useFocusEffect: (effect: () => void) => jest.requireActual('react').useEffect(effect, [effect]),
}));
jest.mock('react-native-safe-area-context', () => ({ ...jest.requireActual('react-native-safe-area-context'), useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

const mockApi = jest.mocked(api);
const BUBBLE = '00000000-0000-4000-8000-0000000000b1';
const MESSAGE = '00000000-0000-4000-8000-0000000000c1';
const card = (over: Partial<FizzCard['message']> = {}): FizzCard => ({
  kind: 'birthday',
  gameId: null,
  subjectId: '00000000-0000-4000-8000-000000000002',
  message: {
    id: MESSAGE, bubbleId: BUBBLE, seq: 1, senderId: '00000000-0000-4000-8000-000000000f12', senderName: 'Fizz', body: 'It’s Ben’s birthday today 🎂 Say something nice.',
    createdAt: '2027-07-14T09:00:00Z', replyTo: null, threadId: null, thread: null, reactions: [], lore: false, bet: null, update: null, plan: null, attachments: [], ...over,
  },
});

function Front() {
  const { cards, setReactions } = useFizzCards(BUBBLE, true);
  return <FizzCards bubbleId={BUBBLE} cards={cards} setReactions={setReactions} />;
}

describe('Fizz cards', () => {
  beforeEach(() => jest.clearAllMocks());

  it('shows a birthday card, takes a heart, and opens the thread to reply', async () => {
    mockApi.listBubbleCards.mockResolvedValue([card()]);
    mockApi.setChatReaction.mockResolvedValue([{ reaction: 'love', count: 1, mine: true }]);
    render(<Front />);
    expect(await screen.findByText(/Ben’s birthday today/)).toBeTruthy();
    expect(screen.getByText('Fizz')).toBeTruthy();

    fireEvent.press(screen.getByLabelText('Heart'));
    await waitFor(() => expect(mockApi.setChatReaction).toHaveBeenCalledWith(MESSAGE, 'love', true));
    expect(await screen.findByLabelText('Take back your heart')).toBeTruthy();

    fireEvent.press(screen.getByLabelText('Reply, 0 replies'));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/thread/[messageId]', params: { messageId: MESSAGE, bubbleId: BUBBLE } });
  });

  it('shows no card, and no error, when there is none or it cannot load', async () => {
    mockApi.listBubbleCards.mockRejectedValue(new Error('offline'));
    render(<Front />);
    await waitFor(() => expect(mockApi.listBubbleCards).toHaveBeenCalled());
    expect(screen.queryByText('Fizz')).toBeNull();
  });
});
