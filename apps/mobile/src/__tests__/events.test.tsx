import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { ActionSheetIOS, Alert } from 'react-native';
import { BubbleError, type EventDetail, type EventSummary } from '@bubble/shared';

import EditEvent from '@/app/(signed-in)/edit-event/[eventId]';
import EventScreen from '@/app/(signed-in)/event/[eventId]';
import Events from '@/app/(signed-in)/events/[bubbleId]';
import NewEvent from '@/app/(signed-in)/new-event';
import { cleanChoices, durationOptions, zonedInstant } from '@/events/form';
import {
  addDays,
  appendPage,
  canManage,
  canRemovePicture,
  countLabel,
  describeWhen,
  deviceTimeZone,
  formatClock,
  formatDay,
  pictureSlots,
  toDateString,
  toTimeString,
} from '@/events/rules';
import { api, media, places, planAssist } from '@/lib/supabase';
import { pickFiles, pickPhoto } from '@/media/pick';

jest.mock('@/lib/supabase', () => ({
  agent: { isOn: async () => false },
  places: { searchPlaces: jest.fn() },
  planAssist: { autofill: jest.fn(), makeCovers: jest.fn() },
  api: {
    createEvent: jest.fn(),
    getEvent: jest.fn(),
    getPost: jest.fn(),
    listEvents: jest.fn(),
    setRsvp: jest.fn(),
    vote: jest.fn(),
    finalizeEvent: jest.fn(),
    editEvent: jest.fn(),
    editPlan: jest.fn(),
    cancelEvent: jest.fn(),
    addEventMedia: jest.fn(),
    removeEventMedia: jest.fn(),
    beginUpload: jest.fn(),
  },
  media: { uploadFile: jest.fn(), finishUpload: jest.fn(), signedUrls: jest.fn() },
}));
jest.mock('@/media/pick', () => ({ pickFiles: jest.fn(), pickPhoto: jest.fn() }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('react-native-maps', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  const { createElement } = jest.requireActual<typeof import('react')>('react');
  return {
    __esModule: true,
    default: (props: object) => createElement(View, props),
    Marker: ({ title }: { title: string }) => createElement(View, { accessibilityLabel: `Pin: ${title}` }),
  };
});
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual<typeof import('react')>('react');
  return {
    useRouter: () => ({ back: mockBack, push: mockPush, replace: mockReplace, dismissTo: mockDismissTo }),
    useLocalSearchParams: () => ({ bubbleId: '00000000-0000-4000-8000-00000000b001', eventId: '00000000-0000-4000-8000-00000000e001' }),
    useFocusEffect: (callback: () => void) => useEffect(callback, [callback]),
    Stack: { Screen: () => null },
    Redirect: () => null,
  };
});
const mockBack = jest.fn();
const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockDismissTo = jest.fn();
let mockIds = 0;
jest.mock('expo-crypto', () => ({ randomUUID: () => `00000000-0000-4000-8000-${String(++mockIds).padStart(12, '0')}` }));
jest.mock('@/auth/AuthProvider', () => ({ useAuth: () => ({ session: { user: { id: 'u-me' } } }) }));
let mockRole: 'admin' | 'member' = 'member';
jest.mock('@/account/AccountProvider', () => ({
  useAccount: () => ({ account: { bubbles: [{ id: '00000000-0000-4000-8000-00000000b001', name: 'Book club', role: mockRole, members: [{ userId: 'u-me', displayName: 'Ada', role: mockRole }, { userId: 'u-other', displayName: 'Grace', role: 'admin' }], look: { theme: null, nameStyle: 'clean', grain: true, cover: null, photo: null, backdrop: null } }] }, refresh: jest.fn() }),
}));

const mockApi = jest.mocked(api);
const mockPlaces = jest.mocked(places);
const mockMedia = jest.mocked(media);
const mockPick = jest.mocked(pickFiles);
const mockPickPhoto = jest.mocked(pickPhoto);
const mockAssist = jest.mocked(planAssist);

const summary = (overrides: Partial<EventSummary> = {}): EventSummary => ({
  id: '00000000-0000-4000-8000-00000000e001',
  bubbleId: '00000000-0000-4000-8000-00000000b001',
  title: 'Brunch',
  status: 'confirmed',
  startsAt: '2030-03-02T18:30:00Z',
  timeZone: 'UTC',
  localDate: '2030-03-02',
  localTime: '18:30',
  durationMinutes: 120,
  locationKind: 'in_person',
  place: 'The Café',
  placeOpen: false,
  organizerId: 'u-other',
  organizerName: 'Grace',
  series: null,
  phase: 'planned',
  hosting: false,
  myResponse: null,
  counts: { yes: 1, maybe: 0, no: 0 },
  ...overrides,
});
const detail = (overrides: Partial<EventDetail> = {}): EventDetail => ({
  ...summary(),
  house: null,
  note: '',
  link: null,
  version: 3,
  createdAt: '2030-01-01T00:00:00Z',
  editedAt: null,
  reminderMinutes: 120,
  responses: [{ userId: 'u-other', name: 'Grace', response: 'yes' }],
  polls: [],
  attachments: [],
  ...overrides,
});
const option = (id: string, extra: object = {}) => ({
  id,
  label: null,
  startsAt: null,
  localDate: null,
  chosen: false,
  votes: 0,
  mine: false,
  voters: [],
  ...extra,
});

beforeEach(() => {
  jest.clearAllMocks();
  mockRole = 'member';
  mockAssist.autofill.mockResolvedValue(null);
  mockAssist.makeCovers.mockResolvedValue(null);
  mockMedia.signedUrls.mockResolvedValue({});
});

describe('event rules', () => {
  it('shows a day and a clock the way people say them', () => {
    expect(formatDay('2030-03-02')).toBe('Sat, Mar 2');
    expect(formatClock('00:05')).toBe('12:05 AM');
    expect(formatClock('12:00')).toBe('12:00 PM');
    expect(formatClock('18:30')).toBe('6:30 PM');
  });

  it('names the time zone only when it differs from the viewer’s', () => {
    expect(describeWhen(summary(), 'UTC')).toBe('Sat, Mar 2 · 6:30 PM');
    expect(describeWhen(summary({ timeZone: 'America/New_York' }), 'UTC')).toBe('Sat, Mar 2 · 6:30 PM (New York time)');
    expect(describeWhen(summary({ localDate: null }), 'UTC')).toBe('Date to be decided');
  });

  it('keeps calendar math on the same day across month ends', () => {
    expect(addDays('2030-02-28', 1)).toBe('2030-03-01');
    expect(toDateString(new Date(2030, 0, 5, 23, 59))).toBe('2030-01-05');
    expect(toTimeString(new Date(2030, 0, 5, 7, 5))).toBe('07:05');
  });

  it('lets organizers and admins manage, and uploaders remove their own pictures', () => {
    expect(canManage({ organizerId: 'a' }, 'a', false)).toBe(true);
    expect(canManage({ organizerId: 'a' }, 'b', true)).toBe(true);
    expect(canManage({ organizerId: 'a' }, 'b', false)).toBe(false);
    expect(canRemovePicture({ organizerId: 'a' }, 'b', 'b', false)).toBe(true);
    expect(canRemovePicture({ organizerId: 'a' }, 'c', 'b', false)).toBe(false);
  });

  it('allows up to 4 pictures at a time and 200 in total', () => {
    expect(pictureSlots(0)).toBe(4);
    expect(pictureSlots(197)).toBe(3);
    expect(pictureSlots(200)).toBe(0);
  });

  it('appends older pages without repeating events', () => {
    const list = appendPage({ items: [summary({ id: 'a' })], cursor: { at: '2030-01-01T00:00:00Z', id: 'a' } }, {
      items: [summary({ id: 'a' }), summary({ id: 'b' })],
      nextCursor: null,
    });
    expect(list.items.map((e) => e.id)).toEqual(['a', 'b']);
    expect(list.cursor).toBeNull();
  });

  it('describes who is going and keeps an unusual length as a choice', () => {
    expect(countLabel({ yes: 3, maybe: 0, no: 1 })).toBe('3 going');
    expect(countLabel({ yes: 3, maybe: 2, no: 1 })).toBe('3 going, 2 maybe');
    expect(durationOptions(75).map((o) => o.key)).toContain('75');
    expect(cleanChoices([' Pizza ', '', '  '])).toEqual(['Pizza']);
  });
});

describe('events list', () => {
  it('loads the upcoming tab and opens an event', async () => {
    mockApi.listEvents.mockResolvedValue({ items: [summary()], nextCursor: null });
    render(<Events />);
    fireEvent.press(await screen.findByRole('button', { name: /Brunch/ }));
    expect(mockApi.listEvents).toHaveBeenCalledWith('00000000-0000-4000-8000-00000000b001', 'upcoming', { limit: 20 });
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/event/[eventId]', params: { eventId: '00000000-0000-4000-8000-00000000e001' } });
  });

  it('switches tabs and shows an empty message', async () => {
    mockApi.listEvents.mockResolvedValue({ items: [], nextCursor: null });
    render(<Events />);
    fireEvent.press(await screen.findByRole('radio', { name: 'Past' }));
    expect(await screen.findByText('Past gatherings will show up here.')).toBeTruthy();
    expect(mockApi.listEvents).toHaveBeenCalledWith('00000000-0000-4000-8000-00000000b001', 'past', { limit: 20 });
  });
});

describe('new event form', () => {
  // Opens the place sheet and keeps what was typed, without a map pin.
  function addPlace(label: string, button = 'Add a place') {
    fireEvent.press(screen.getByRole('button', { name: button }));
    fireEvent.changeText(screen.getByLabelText('Search for a place'), label);
    fireEvent.press(screen.getByRole('button', { name: `Use ${label} without a map pin` }));
  }

  it('asks for a title before it contacts the server', async () => {
    render(<NewEvent />);
    fireEvent.press(screen.getByRole('button', { name: 'Create plan' }));
    expect(await screen.findByText('Use 1–120 characters for the title.')).toBeTruthy();
    expect(mockApi.createEvent).not.toHaveBeenCalled();
  });

  it('asks for a place when the plan is in person', async () => {
    render(<NewEvent />);
    fireEvent.changeText(screen.getByLabelText('Title'), 'Brunch');
    fireEvent.press(screen.getByRole('button', { name: 'Create plan' }));
    expect(await screen.findByText('Enter a place for the event.')).toBeTruthy();
  });

  it('uses the start of the description as the title, and sends the 2 hour reminder by default', async () => {
    mockApi.createEvent.mockResolvedValue(detail());
    render(<NewEvent />);
    fireEvent.changeText(screen.getByLabelText('Describe your plan'), 'Pizza night at mine.\nBring a topping!');
    addPlace('Mine');
    fireEvent.press(screen.getByRole('button', { name: 'Create plan' }));
    await waitFor(() => expect(mockApi.createEvent).toHaveBeenCalled());
    expect(mockApi.createEvent.mock.calls[0]![0]).toMatchObject({
      title: 'Pizza night at mine',
      description: 'Pizza night at mine.\nBring a topping!',
      place: 'Mine',
      placeCoord: null,
      places: [],
      times: ['18:00'],
      durations: [120],
      pollCloses: null,
      reminderMinutes: 120,
    });
    expect(mockApi.createEvent.mock.calls[0]![0]).not.toHaveProperty('repeat');
  });

  it('offers no In person or Online choice, and always makes an in-person plan', async () => {
    mockApi.createEvent.mockResolvedValue(detail());
    render(<NewEvent />);
    expect(screen.queryByRole('radio', { name: 'Online' })).toBeNull();
    expect(screen.queryByRole('radio', { name: 'In person' })).toBeNull();
    expect(screen.queryByLabelText('Link')).toBeNull();
    fireEvent.changeText(screen.getByLabelText('Title'), 'Dinner');
    addPlace('Luigi’s');
    fireEvent.press(screen.getByRole('button', { name: 'Create plan' }));
    await waitFor(() => expect(mockDismissTo).toHaveBeenCalledWith({ pathname: '/feed/[id]', params: { id: '00000000-0000-4000-8000-00000000b001', tab: 'chat' } }));
    const sent = mockApi.createEvent.mock.calls[0]![0];
    expect(sent).toMatchObject({ bubbleId: '00000000-0000-4000-8000-00000000b001', title: 'Dinner', locationKind: 'in_person', place: 'Luigi’s', link: null, choices: [], time: '18:00' });
    expect(sent.dates).toHaveLength(1);
  });

  it('adds alternate dates as rows through a sheet, and deletes one with its swipe action', () => {
    render(<NewEvent />);
    expect(screen.queryByRole('radio', { name: 'Weekly' })).toBeNull();
    expect(screen.queryByText('Voting closes')).toBeNull();
    // The only date can't be deleted, so it has no swipe action.
    expect(screen.getByRole('button', { name: /^Date option 1/ }).props.accessibilityActions).toBeUndefined();
    fireEvent.press(screen.getByRole('button', { name: 'Add another date' }));
    expect(screen.getByText('Add a date')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    const second = screen.getByRole('button', { name: /^Date option 2/ });
    expect(screen.getByRole('button', { name: 'Create plan and start polls' })).toBeTruthy();
    expect(screen.getByText('Voting closes')).toBeTruthy();
    fireEvent(second, 'accessibilityAction', { nativeEvent: { actionName: 'delete' } });
    expect(screen.queryByRole('button', { name: /^Date option 2/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Create plan' })).toBeTruthy();
  });

  it('turns a second place into a poll, and lets a place be cancelled out of the sheet', () => {
    render(<NewEvent />);
    fireEvent.press(screen.getByRole('button', { name: 'Add a place' }));
    expect(screen.getByText('Choose a place')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('button', { name: /^Place option 1/ })).toBeNull();
    addPlace('Thai');
    expect(screen.getByRole('button', { name: 'Create plan' })).toBeTruthy();
    addPlace('Pizza', 'Add another place');
    expect(screen.getByRole('button', { name: /^Place option 2/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Create plan and start polls' })).toBeTruthy();
    fireEvent(screen.getByRole('button', { name: /^Place option 1/ }), 'accessibilityAction', { nativeEvent: { actionName: 'delete' } });
    expect(screen.getByRole('button', { name: 'Create plan' })).toBeTruthy();
  });

  it('searches for a place, shows it on the map and sends its pin', async () => {
    jest.useFakeTimers({ now: new Date('2030-01-01T12:00:00Z'), advanceTimers: true });
    try {
      const tartine = { name: 'Tartine Bakery', address: '600 Guerrero Street', label: 'Tartine Bakery, 600 Guerrero Street', lat: 37.76, lng: -122.42 };
      mockPlaces.searchPlaces.mockResolvedValue([tartine]);
      mockApi.createEvent.mockResolvedValue(detail());
      render(<NewEvent />);
      fireEvent.changeText(screen.getByLabelText('Title'), 'Brunch');
      fireEvent.press(screen.getByRole('button', { name: 'Add a place' }));
      fireEvent.changeText(screen.getByLabelText('Search for a place'), 'tartine');
      expect(mockPlaces.searchPlaces).not.toHaveBeenCalled();
      act(() => jest.advanceTimersByTime(800));
      expect(mockPlaces.searchPlaces).toHaveBeenCalledWith('tartine');
      expect(screen.getByRole('button', { name: 'Use this place' }).props.accessibilityState.disabled).toBe(true);
      fireEvent.press(await screen.findByRole('radio', { name: tartine.label }));
      expect(screen.getByLabelText(`Pin: ${tartine.label}`)).toBeTruthy();
      expect(mockPlaces.searchPlaces).toHaveBeenCalledTimes(1);
      fireEvent.press(screen.getByRole('button', { name: 'Use this place' }));
      expect(screen.getByRole('button', { name: new RegExp(`^Place option 1: ${tartine.label}`) })).toBeTruthy();
      fireEvent.press(screen.getByRole('button', { name: 'Create plan' }));
      await waitFor(() => expect(mockApi.createEvent).toHaveBeenCalled());
      expect(mockApi.createEvent.mock.calls[0]![0]).toMatchObject({ place: tartine.label, placeCoord: { lat: 37.76, lng: -122.42 } });
    } finally {
      jest.useRealTimers();
    }
  });

  it('says so when place search fails', async () => {
    jest.useFakeTimers({ now: new Date('2030-01-01T12:00:00Z'), advanceTimers: true });
    try {
      mockPlaces.searchPlaces.mockRejectedValue(new BubbleError('network', 'Place search isn’t available right now. Try again.'));
      render(<NewEvent />);
      fireEvent.press(screen.getByRole('button', { name: 'Add a place' }));
      fireEvent.changeText(screen.getByLabelText('Search for a place'), 'tartine');
      act(() => jest.advanceTimersByTime(800));
      expect(await screen.findByText('Place search isn’t available right now. Try again.')).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });

  it('sends each date’s own time and length, and several places as a poll that closes a day before', async () => {
    jest.useFakeTimers({ now: new Date('2030-01-01T12:00:00Z'), advanceTimers: true });
    try {
      mockApi.createEvent.mockResolvedValue(detail());
      render(<NewEvent />);
      fireEvent.changeText(screen.getByLabelText('Title'), 'Dinner');
      addPlace('Thai');
      addPlace('Pizza', 'Add another place');
      fireEvent.press(screen.getByRole('button', { name: 'Add another date' }));
      fireEvent.press(screen.getByRole('button', { name: 'Save' }));
      fireEvent.press(screen.getByRole('button', { name: 'Add a question' }));
      fireEvent.changeText(screen.getByLabelText('Option 1'), 'Codenames');
      fireEvent.changeText(screen.getByLabelText('Option 2'), 'Catan');
      fireEvent.press(screen.getByRole('button', { name: 'Create plan and start polls' }));
      await waitFor(() => expect(mockApi.createEvent).toHaveBeenCalled());
      const sent = mockApi.createEvent.mock.calls[0]![0];
      expect(sent).toMatchObject({
        place: null,
        places: ['Thai', 'Pizza'],
        placeCoords: [null, null],
        choices: ['Codenames', 'Catan'],
        times: ['18:00', '18:00'],
        durations: [120, 120],
        durationMinutes: null,
      });
      expect(sent.dates).toEqual(['2030-01-02', '2030-01-03']);
      expect(new Date(sent.pollCloses!).getTime()).toBe(zonedInstant('2030-01-02', '18:00', deviceTimeZone()).getTime() - 86_400_000);
    } finally {
      jest.useRealTimers();
    }
  });

  it('changes the reminder from a bubble menu', async () => {
    mockApi.createEvent.mockResolvedValue(detail());
    render(<NewEvent />);
    fireEvent.changeText(screen.getByLabelText('Title'), 'Walk');
    addPlace('Park');
    fireEvent.press(screen.getByRole('button', { name: 'Reminder: 2 hours before' }));
    fireEvent.press(screen.getByRole('menuitem', { name: 'No reminder' }));
    expect(screen.getByRole('button', { name: 'Reminder: No reminder' })).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Create plan' }));
    await waitFor(() => expect(mockApi.createEvent).toHaveBeenCalled());
    expect(mockApi.createEvent.mock.calls[0]![0].reminderMinutes).toBeNull();
  });

  it('labels the reminder and duration menus so their choices make sense', () => {
    render(<NewEvent />);
    expect(screen.getByText('Reminder')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: /^Date option 1/ }));
    expect(screen.getByText('Duration')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Duration: 2 hours' })).toBeTruthy();
  });

  describe('autofill', () => {
    const found = {
      title: 'Brunch at Tartine',
      kind: null,
      link: null,
      dates: [{ date: '2030-01-05', time: '11:00', durationMinutes: 90 }],
      places: ['Tartine Bakery'],
      note: 'Bring a friend',
    };
    const fake = () => jest.useFakeTimers({ now: new Date('2030-01-01T12:00:00Z'), advanceTimers: true });
    const settle = async () => {
      await act(async () => {
        jest.advanceTimersByTime(1500);
      });
    };

    it('reads the description once typing stops, with no button, and fills in what it finds', async () => {
      fake();
      try {
        mockAssist.autofill.mockResolvedValue(found);
        render(<NewEvent />);
        expect(screen.queryByRole('button', { name: /auto-?fill/i })).toBeNull();
        fireEvent.changeText(screen.getByLabelText('Describe your plan'), 'Brunch at Tartine Saturday 11am');
        act(() => jest.advanceTimersByTime(1000));
        expect(mockAssist.autofill).not.toHaveBeenCalled();
        fireEvent.changeText(screen.getByLabelText('Describe your plan'), 'Brunch at Tartine Saturday 11am for 90 minutes');
        await settle();
        expect(mockAssist.autofill).toHaveBeenCalledTimes(1);
        expect(mockAssist.autofill).toHaveBeenCalledWith('Brunch at Tartine Saturday 11am for 90 minutes', '2030-01-01', expect.any(String));
        expect(await screen.findByText('Filled in title, dates, places and notes')).toBeTruthy();
        expect(screen.getByLabelText('Title').props.value).toBe('Brunch at Tartine');
        expect(screen.getByRole('button', { name: /^Place option 1: Tartine Bakery/ })).toBeTruthy();
        expect(screen.getByRole('button', { name: /^Date option 1: Sat, Jan 5 · 11:00 AM · 1½ hours/ })).toBeTruthy();
        expect(screen.getByLabelText('Notes').props.value).toBe('Bring a friend');
      } finally {
        jest.useRealTimers();
      }
    });

    it('puts everything back with Undo and does not fill those parts again', async () => {
      fake();
      try {
        mockAssist.autofill.mockResolvedValue(found);
        render(<NewEvent />);
        fireEvent.changeText(screen.getByLabelText('Describe your plan'), 'Brunch at Tartine Saturday 11am');
        await settle();
        fireEvent.press(await screen.findByRole('button', { name: 'Undo autofill' }));
        expect(screen.getByLabelText('Title').props.value).toBe('');
        expect(screen.queryByRole('button', { name: /^Place option 1/ })).toBeNull();
        expect(screen.getByRole('button', { name: /^Date option 1: .* 6:00 PM · 2 hours/ })).toBeTruthy();
        fireEvent.changeText(screen.getByLabelText('Describe your plan'), 'Brunch at Tartine Saturday 11am sharp');
        await settle();
        expect(mockAssist.autofill).toHaveBeenCalledTimes(2);
        expect(screen.getByLabelText('Title').props.value).toBe('');
      } finally {
        jest.useRealTimers();
      }
    });

    it('never overwrites what the host entered themselves', async () => {
      fake();
      try {
        mockAssist.autofill.mockResolvedValue(found);
        render(<NewEvent />);
        fireEvent.changeText(screen.getByLabelText('Title'), 'My own title');
        addPlace('My place');
        fireEvent.changeText(screen.getByLabelText('Describe your plan'), 'Brunch at Tartine Saturday 11am');
        await settle();
        expect(await screen.findByText('Filled in dates and notes')).toBeTruthy();
        expect(screen.getByLabelText('Title').props.value).toBe('My own title');
        expect(screen.getByRole('button', { name: /^Place option 1: My place/ })).toBeTruthy();
        expect(screen.queryByRole('button', { name: /^Place option 2/ })).toBeNull();
      } finally {
        jest.useRealTimers();
      }
    });

    it('keeps the plan in person even when the description sounds online', async () => {
      fake();
      try {
        mockAssist.autofill.mockResolvedValue({ ...found, kind: 'online', link: 'https://meet.example.test/x' });
        render(<NewEvent />);
        fireEvent.changeText(screen.getByLabelText('Describe your plan'), 'Brunch on Zoom Saturday 11am');
        await settle();
        expect(await screen.findByText('Filled in title, dates, places and notes')).toBeTruthy();
        expect(screen.getByRole('button', { name: /^Place option 1: Tartine Bakery/ })).toBeTruthy();
        expect(screen.queryByLabelText('Link')).toBeNull();
      } finally {
        jest.useRealTimers();
      }
    });

    it('offers titles as you type, and uses the first one when you skip it', async () => {
      mockApi.createEvent.mockResolvedValue(detail());
      render(<NewEvent />);
      fireEvent.changeText(screen.getByLabelText('Describe your plan'), 'Brunch on Saturday');
      fireEvent.press(screen.getByRole('button', { name: 'Use the title Slow morning' }));
      expect(screen.getByLabelText('Title').props.value).toBe('Slow morning');
      fireEvent.press(screen.getByRole('button', { name: 'Use the title Slow morning' }));
      addPlace('Tartine');
      fireEvent.press(screen.getByRole('button', { name: 'Create plan' }));
      await waitFor(() => expect(mockApi.createEvent).toHaveBeenCalledWith(expect.objectContaining({ title: 'Saturday brunch' })));
    });

    it('reads the day, time and place on the phone when the service is not set up or fails', async () => {
      fake();
      try {
        render(<NewEvent />);
        fireEvent.changeText(screen.getByLabelText('Describe your plan'), 'Brunch at Tartine Saturday 11am');
        await settle();
        expect(mockAssist.autofill).toHaveBeenCalledTimes(1);
        expect(await screen.findByText('Filled in dates and places')).toBeTruthy();
        expect(screen.getByRole('button', { name: /^Date option 1: Sat.*11:00/ })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Place option 1: Tartine' })).toBeTruthy();
        mockAssist.autofill.mockRejectedValue(new BubbleError('network', 'Wait a moment and try again.'));
        fireEvent.changeText(screen.getByLabelText('Describe your plan'), 'Brunch at Tartine Sunday 11am');
        await settle();
        expect(mockAssist.autofill).toHaveBeenCalledTimes(2);
        expect(screen.getByRole('button', { name: /^Date option 1: Sun.*11:00/ })).toBeTruthy();
        expect(screen.queryByText(/Filling in|Wait a moment/)).toBeNull();
      } finally {
        jest.useRealTimers();
      }
    });

    it('waits for a real description before it reads anything', async () => {
      fake();
      try {
        render(<NewEvent />);
        fireEvent.changeText(screen.getByLabelText('Describe your plan'), 'Pizza');
        await settle();
        expect(mockAssist.autofill).not.toHaveBeenCalled();
      } finally {
        jest.useRealTimers();
      }
    });
  });

  describe('cover', () => {
    const ids = ['00000000-0000-4000-8000-0000000c0001', '00000000-0000-4000-8000-0000000c0002', '00000000-0000-4000-8000-0000000c0003'];
    const covers = ids.map((mediaId, i) => ({ mediaId, path: `b-1/c-${i + 1}` }));

    it('makes three covers on demand, lets the host pick the second, and sends it with the plan', async () => {
      mockAssist.makeCovers.mockResolvedValue(covers);
      mockApi.createEvent.mockResolvedValue(detail());
      render(<NewEvent />);
      fireEvent.changeText(screen.getByLabelText('Title'), 'Brunch');
      fireEvent.changeText(screen.getByLabelText('Describe your plan'), 'Brunch at Tartine on Saturday');
      addPlace('Tartine');
      expect(mockAssist.makeCovers).not.toHaveBeenCalled();
      fireEvent.press(screen.getByRole('button', { name: 'Add a cover' }));
      expect(await screen.findByRole('button', { name: 'Cover option 3' })).toBeTruthy();
      expect(mockAssist.makeCovers).toHaveBeenCalledWith('00000000-0000-4000-8000-00000000b001', 'Brunch', 'Brunch at Tartine on Saturday');
      expect(screen.getByRole('button', { name: 'Use this cover' }).props.accessibilityState.disabled).toBe(true);
      fireEvent.press(screen.getByRole('button', { name: 'Cover option 2' }));
      fireEvent.press(screen.getByRole('button', { name: 'Use this cover' }));
      expect(await screen.findByRole('button', { name: 'Change cover' })).toBeTruthy();
      fireEvent.press(screen.getByRole('button', { name: 'Create plan' }));
      await waitFor(() => expect(mockApi.createEvent).toHaveBeenCalled());
      expect(mockApi.createEvent.mock.calls[0]![0].coverId).toBe(ids[1]);
    });

    it('keeps the covers when the sheet is reopened, and makes new ones only when asked', async () => {
      mockAssist.makeCovers.mockResolvedValue(covers);
      render(<NewEvent />);
      fireEvent.changeText(screen.getByLabelText('Describe your plan'), 'Brunch at Tartine on Saturday');
      fireEvent.press(screen.getByRole('button', { name: 'Add a cover' }));
      await screen.findByRole('button', { name: 'Cover option 1' });
      fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
      fireEvent.press(screen.getByRole('button', { name: 'Add a cover' }));
      expect(await screen.findByRole('button', { name: 'Cover option 1' })).toBeTruthy();
      expect(mockAssist.makeCovers).toHaveBeenCalledTimes(1);
      fireEvent.press(screen.getByRole('button', { name: 'Make new covers' }));
      await waitFor(() => expect(mockAssist.makeCovers).toHaveBeenCalledTimes(2));
    });

    it('offers only a photo of their own when covers are not available yet, and sends no cover if none is chosen', async () => {
      mockApi.createEvent.mockResolvedValue(detail());
      render(<NewEvent />);
      fireEvent.changeText(screen.getByLabelText('Describe your plan'), 'Brunch at Tartine on Saturday');
      fireEvent.press(screen.getByRole('button', { name: 'Add a cover' }));
      expect(await screen.findByText('Covers can’t be made yet. You can use a photo of your own.')).toBeTruthy();
      expect(screen.queryByRole('button', { name: /Make (new )?covers/ })).toBeNull();
      fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
      fireEvent.changeText(screen.getByLabelText('Title'), 'Brunch');
      addPlace('Tartine');
      fireEvent.press(screen.getByRole('button', { name: 'Create plan' }));
      await waitFor(() => expect(mockApi.createEvent).toHaveBeenCalled());
      expect(mockApi.createEvent.mock.calls[0]![0].coverId).toBeUndefined();
    });

    it('uploads the host’s own photo and uses it as the cover', async () => {
      mockApi.beginUpload.mockResolvedValue({ mediaId: ids[0], path: 'b-1/own' } as never);
      mockMedia.uploadFile.mockResolvedValue(undefined);
      mockMedia.finishUpload.mockResolvedValue(undefined);
      jest.spyOn(global, 'fetch').mockResolvedValue({ arrayBuffer: async () => new ArrayBuffer(4) } as Response);
      mockPickPhoto.mockResolvedValue({ files: [{ uri: 'file:///a.jpg', contentType: 'image/jpeg', byteSize: 1000, durationMs: null, width: 10, height: 10 }], problems: [] });
      mockApi.createEvent.mockResolvedValue(detail());
      render(<NewEvent />);
      fireEvent.changeText(screen.getByLabelText('Title'), 'Brunch');
      addPlace('Tartine');
      fireEvent.press(screen.getByRole('button', { name: 'Add a cover' }));
      fireEvent.press(screen.getByRole('button', { name: 'Choose your own photo' }));
      fireEvent.press(await screen.findByRole('button', { name: 'Your photo' }));
      fireEvent.press(screen.getByRole('button', { name: 'Use this cover' }));
      fireEvent.press(await screen.findByRole('button', { name: 'Create plan' }));
      await waitFor(() => expect(mockApi.createEvent).toHaveBeenCalled());
      expect(mockApi.beginUpload).toHaveBeenCalledWith(expect.objectContaining({ bubbleId: '00000000-0000-4000-8000-00000000b001', contentType: 'image/jpeg' }));
      expect(mockApi.createEvent.mock.calls[0]![0].coverId).toBe(ids[0]);
    });
  });

  it('explains polls behind an info button, and keeps notes out of the way until asked for', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    mockApi.createEvent.mockResolvedValue(detail());
    render(<NewEvent />);
    fireEvent.press(screen.getByRole('button', { name: 'About When' }));
    expect(alert).toHaveBeenCalledWith('When', expect.stringContaining('everyone votes'));
    expect(screen.queryByLabelText('Notes')).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: 'Add notes' }));
    fireEvent.changeText(screen.getByLabelText('Notes'), 'Park on Pine');
    fireEvent.changeText(screen.getByLabelText('Title'), 'Walk');
    addPlace('Park');
    fireEvent.press(screen.getByRole('button', { name: 'Create plan' }));
    await waitFor(() => expect(mockApi.createEvent).toHaveBeenCalled());
    expect(mockApi.createEvent.mock.calls[0]![0].note).toBe('Park on Pine');
  });

  it('retries a dropped request with the same id and uses a new one after an edit', async () => {
    mockApi.createEvent.mockRejectedValueOnce(new BubbleError('network', 'Check your connection.')).mockResolvedValue(detail());
    render(<NewEvent />);
    fireEvent.changeText(screen.getByLabelText('Title'), 'Brunch');
    addPlace('Café');
    fireEvent.press(screen.getByRole('button', { name: 'Create plan' }));
    expect(await screen.findByText('Check your connection.')).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Create plan' }));
    await waitFor(() => expect(mockApi.createEvent).toHaveBeenCalledTimes(2));
    expect(mockApi.createEvent.mock.calls[1]![0].requestId).toBe(mockApi.createEvent.mock.calls[0]![0].requestId);
  });
});

const pickLabel = (label: string) =>
  jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation((options, done) => done(options.options.indexOf(label)));

describe('event screen', () => {
  it('records an answer and shows the server’s counts', async () => {
    mockApi.getEvent.mockResolvedValue(detail());
    mockApi.setRsvp.mockResolvedValue(detail({ myResponse: 'yes', counts: { yes: 2, maybe: 0, no: 0 } }));
    render(<EventScreen />);
    fireEvent.press(await screen.findByRole('radio', { name: 'I’m in' }));
    expect(mockApi.setRsvp).toHaveBeenCalledWith('00000000-0000-4000-8000-00000000e001', 'yes');
    expect((await screen.findByRole('radio', { name: 'I’m in' })).props.accessibilityState).toMatchObject({ checked: true });
  });

  it('withdraws an answer when the same one is chosen again', async () => {
    mockApi.getEvent.mockResolvedValue(detail({ myResponse: 'maybe' }));
    mockApi.setRsvp.mockResolvedValue(detail());
    render(<EventScreen />);
    fireEvent.press(await screen.findByRole('radio', { name: 'Maybe' }));
    expect(mockApi.setRsvp).toHaveBeenCalledWith('00000000-0000-4000-8000-00000000e001', null);
  });

  it('does not ask for an RSVP until the date is confirmed', async () => {
    mockApi.getEvent.mockResolvedValue(detail({ status: 'proposed', localDate: null, startsAt: null, phase: null }));
    render(<EventScreen />);
    expect(await screen.findByText('Date to be decided')).toBeTruthy();
    expect(screen.queryByRole('radio', { name: 'I’m in' })).toBeNull();
  });

  it('shows each date option’s own start and length, and a map for a pinned place', async () => {
    const polls = [
      {
        id: 'p-1',
        kind: 'date' as const,
        closed: false,
        options: [
          option('o-1', { startsAt: '2030-03-02T18:30:00Z', localDate: '2030-03-02', durationMinutes: 120 }),
          option('o-2', { startsAt: '2030-03-03T10:00:00Z', localDate: '2030-03-03' }),
        ],
      },
    ];
    mockApi.getEvent.mockResolvedValue(detail({ polls, placeLat: 37.76, placeLng: -122.42 }));
    render(<EventScreen />);
    expect(await screen.findByRole('checkbox', { name: /Sat, Mar 2 · 6:30 PM · 2 hours/ })).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: /Sun, Mar 3 · 10:00 AM,/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open The Café in Maps' })).toBeTruthy();
  });

  it('votes on a date and lets only managers pick one', async () => {
    const polls = [{ id: 'p-1', kind: 'date' as const, closed: false, options: [option('o-1', { startsAt: '2030-03-02T18:30:00Z', localDate: '2030-03-02' }), option('o-2', { startsAt: '2030-03-03T18:30:00Z', localDate: '2030-03-03' })] }];
    mockApi.getEvent.mockResolvedValue(detail({ status: 'proposed', localDate: null, startsAt: null, polls }));
    mockApi.vote.mockResolvedValue(detail({ status: 'proposed', localDate: null, polls }));
    const { unmount } = render(<EventScreen />);
    fireEvent.press(await screen.findByRole('checkbox', { name: /Sat, Mar 2/ }));
    expect(mockApi.vote).toHaveBeenCalledWith('o-1', true);
    expect(screen.queryByText('Pick this date')).toBeNull();
    unmount();

    mockRole = 'admin';
    render(<EventScreen />);
    expect(await screen.findAllByText('Pick this date')).toHaveLength(2);
  });

  it('pins the place poll over the replies, and lets the host decide it after voting closes', async () => {
    mockRole = 'admin';
    const polls = [
      {
        id: 'p-9',
        kind: 'place' as const,
        closed: false,
        closesAt: '2020-01-02T00:00:00Z',
        options: [option('o-1', { label: 'Thai', votes: 1 }), option('o-2', { label: 'Pizza', votes: 1 })],
      },
    ];
    mockApi.getEvent.mockResolvedValue(detail({ status: 'confirmed', place: null, placeOpen: true, postId: '00000000-0000-4000-8000-0000000000a1', polls }));
    mockApi.getPost.mockResolvedValue({
      post: { id: '00000000-0000-4000-8000-0000000000a1', bubbleId: '00000000-0000-4000-8000-00000000b001', kind: 'plan', body: 'Dinner somewhere nice', version: 1, authorId: 'u-other', authorName: 'Grace', createdAt: '2030-01-01T00:00:00Z', editedAt: null, replyCount: 1, reactions: [], activity: null, attachments: [] },
      replies: [{ id: '00000000-0000-4000-8000-0000000000c1', postId: '00000000-0000-4000-8000-0000000000a1', parentId: null, body: 'Thai for me', authorId: 'u-other', authorName: 'Grace', createdAt: '2030-01-01T01:00:00Z', reactions: [] }],
    });
    mockApi.finalizeEvent.mockResolvedValue(detail());
    const alert = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => buttons?.[1]?.onPress?.());
    render(<EventScreen />);
    expect(await screen.findByText('Where should we meet?')).toBeTruthy();
    expect(await screen.findByText('Thai for me')).toBeTruthy();
    expect(screen.getByText(/^Place to be decided/)).toBeTruthy();
    expect(screen.getByText('Dinner somewhere nice')).toBeTruthy();
    expect(screen.getByText(/Voting is closed with a tie/)).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: /Pick Pizza/ }));
    await waitFor(() => expect(mockApi.finalizeEvent).toHaveBeenCalledWith('00000000-0000-4000-8000-00000000e001', 'o-2', 3));
    alert.mockRestore();
  });

  it('confirms before picking a date, then sends the version it saw', async () => {
    mockRole = 'admin';
    const polls = [{ id: 'p-1', kind: 'date' as const, closed: false, options: [option('o-2', { startsAt: '2030-03-03T18:30:00Z', localDate: '2030-03-03' })] }];
    mockApi.getEvent.mockResolvedValue(detail({ status: 'proposed', localDate: null, startsAt: null, polls }));
    mockApi.finalizeEvent.mockResolvedValue(detail());
    const alert = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => buttons?.[1]?.onPress?.());
    render(<EventScreen />);
    fireEvent.press(await screen.findByRole('button', { name: /Pick Sun, Mar 3/ }));
    expect(alert).toHaveBeenCalled();
    await waitFor(() => expect(mockApi.finalizeEvent).toHaveBeenCalledWith('00000000-0000-4000-8000-00000000e001', 'o-2', 3));
    alert.mockRestore();
  });

  it('reloads the event when someone else changed it first', async () => {
    mockRole = 'admin';
    mockApi.getEvent.mockResolvedValue(detail());
    mockApi.cancelEvent.mockRejectedValue(new BubbleError('version_conflict', 'This was changed by someone else. Review it and try again.'));
    const alert = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => buttons?.[1]?.onPress?.());
    render(<EventScreen />);
    pickLabel('Cancel this plan');
    fireEvent.press(await screen.findByRole('button', { name: 'Manage' }));
    expect(await screen.findByText(/changed by someone else/)).toBeTruthy();
    expect(mockApi.cancelEvent).toHaveBeenCalledWith('00000000-0000-4000-8000-00000000e001', 3, false);
    await waitFor(() => expect(mockApi.getEvent).toHaveBeenCalledTimes(2));
    alert.mockRestore();
  });

  it('offers a series cancel only for a series, and hides management from other members', async () => {
    mockApi.getEvent.mockResolvedValue(detail({ series: { id: '00000000-0000-4000-8000-00000000a001', frequency: 'weekly', number: 1, count: 4 } }));
    const { unmount } = render(<EventScreen />);
    expect(await screen.findByText('Gathering 1 of 4, weekly')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Manage' })).toBeNull();
    unmount();

    mockRole = 'admin';
    render(<EventScreen />);
    const sheet = pickLabel('Cancel');
    fireEvent.press(await screen.findByRole('button', { name: 'Manage' }));
    expect(sheet.mock.calls.at(-1)![0].options).toContain('Cancel this and later ones');
  });

  it('uploads picked pictures, adds them to the event and clears the tray', async () => {
    mockApi.getEvent.mockResolvedValue(detail());
    mockApi.addEventMedia.mockResolvedValue(detail());
    mockApi.beginUpload.mockResolvedValue({ mediaId: '00000000-0000-4000-8000-00000000000a', path: 'b-1/m-1' } as never);
    mockMedia.uploadFile.mockResolvedValue(undefined);
    mockMedia.finishUpload.mockResolvedValue(undefined);
    jest.spyOn(global, 'fetch').mockResolvedValue({ arrayBuffer: async () => new ArrayBuffer(4) } as Response);
    mockPick.mockResolvedValue({ files: [{ uri: 'file:///a.jpg', contentType: 'image/jpeg', byteSize: 1000, durationMs: null, width: 10, height: 10 }], problems: [] });
    render(<EventScreen />);
    fireEvent.press(await screen.findByRole('button', { name: 'Add photos or videos' }));
    fireEvent.press(await screen.findByRole('button', { name: 'Add 1 to pictures' }));
    await waitFor(() =>
      expect(mockApi.addEventMedia).toHaveBeenCalledWith({
        eventId: '00000000-0000-4000-8000-00000000e001',
        mediaIds: ['00000000-0000-4000-8000-00000000000a'],
        requestId: expect.any(String),
      }),
    );
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Add 1 to pictures' })).toBeNull());
  });
});

describe('edit event form', () => {
  const EVENT_ID = '00000000-0000-4000-8000-00000000e001';

  it('saves changes with the version it loaded', async () => {
    mockApi.getEvent.mockResolvedValue(detail({ title: 'Brunch' }));
    mockApi.editPlan.mockResolvedValue(detail({ title: 'Late brunch' }));
    render(<EditEvent />);
    fireEvent.changeText(await screen.findByLabelText('Title'), 'Late brunch');
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Save changes' })));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    expect(mockApi.editPlan.mock.calls[0]![0]).toMatchObject({
      eventId: EVENT_ID,
      title: 'Late brunch',
      version: 3,
      dates: [{ id: null, date: '2030-03-02', time: '18:30', durationMinutes: 120 }],
      dateSelected: 0,
      places: [{ id: null, label: 'The Café', coord: null }],
      placeSelected: 0,
      resendDates: false,
      resendPlaces: false,
      pollCloses: null,
    });
  });

  it('shows the date and place as rows with a green check, and no In person or Online choice', async () => {
    mockApi.getEvent.mockResolvedValue(detail({ placeLat: 37.76, placeLng: -122.42 }));
    render(<EditEvent />);
    expect(await screen.findByRole('button', { name: /^Date option 1: .*6:30 PM · 2 hours/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Place option 1: The Café/ })).toBeTruthy();
    expect(screen.getByRole('radio', { name: /^Choose Date option 1/, selected: true })).toBeTruthy();
    expect(screen.getByRole('radio', { name: /^Choose Place option 1/, selected: true })).toBeTruthy();
    expect(screen.queryByRole('radio', { name: 'Online' })).toBeNull();
    expect(screen.queryByText('Send poll again')).toBeNull();
  });

  it('changes the length in the date sheet, and sends it with the date and time', async () => {
    mockApi.getEvent.mockResolvedValue(detail());
    mockApi.editPlan.mockResolvedValue(detail());
    render(<EditEvent />);
    fireEvent.press(await screen.findByRole('button', { name: /^Date option 1: / }));
    expect(screen.getByRole('button', { name: 'Duration: 2 hours' })).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Save changes' })));
    expect(mockApi.editPlan.mock.calls[0]![0]).toMatchObject({ dates: [{ date: '2030-03-02', time: '18:30', durationMinutes: 120 }] });
  });

  it('searches for another place in the sheet and sends its pin', async () => {
    jest.useFakeTimers({ now: new Date('2030-01-01T12:00:00Z'), advanceTimers: true });
    try {
      const tartine = { name: 'Tartine Bakery', address: '600 Guerrero Street', label: 'Tartine Bakery, 600 Guerrero Street', lat: 37.76, lng: -122.42 };
      mockPlaces.searchPlaces.mockResolvedValue([tartine]);
      mockApi.getEvent.mockResolvedValue(detail());
      mockApi.editPlan.mockResolvedValue(detail());
      render(<EditEvent />);
      fireEvent.press(await screen.findByRole('button', { name: /^Place option 1: The Café/ }));
      fireEvent.changeText(screen.getByLabelText('Search for a place'), 'tartine');
      act(() => jest.advanceTimersByTime(800));
      fireEvent.press(await screen.findByRole('radio', { name: tartine.label }));
      fireEvent.press(screen.getByRole('button', { name: 'Use this place' }));
      expect(screen.getByRole('button', { name: new RegExp(`^Place option 1: ${tartine.label}`) })).toBeTruthy();
      await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Save changes' })));
      expect(mockApi.editPlan.mock.calls[0]![0]).toMatchObject({ places: [{ label: tartine.label, coord: { lat: 37.76, lng: -122.42 } }], placeSelected: 0 });
    } finally {
      jest.useRealTimers();
    }
  });

  describe('with polls', () => {
    const dateOption = (id: string, day: string, extra: object = {}) =>
      option(id, { startsAt: `${day}T18:30:00Z`, localDate: day, durationMinutes: 120, ...extra });
    const placeOption = (id: string, label: string, extra: object = {}) => option(id, { label, ...extra });
    const [D1, D2, P1, P2] = ['d1', 'd2', 'a1', 'a2'].map((n) => `00000000-0000-4000-8000-0000000000${n}`) as [string, string, string, string];
    const polled = (closed: boolean, chosen: string | null = D1) =>
      detail({
        polls: [
          {
            id: '00000000-0000-4000-8000-0000000000b1',
            kind: 'date',
            closed,
            closesAt: null,
            options: [dateOption(D1, '2030-03-02', { chosen: chosen === D1, votes: 2 }), dateOption(D2, '2030-03-03', { chosen: chosen === D2, votes: 1 })],
          },
          {
            id: '00000000-0000-4000-8000-0000000000b2',
            kind: 'place',
            closed,
            closesAt: null,
            options: [placeOption(P1, 'The Café', { chosen: true }), placeOption(P2, 'Thai House')],
          },
        ],
      });

    it('lists every option, with a green check on the chosen one and its votes', async () => {
      mockApi.getEvent.mockResolvedValue(polled(true));
      render(<EditEvent />);
      expect(await screen.findByRole('radio', { name: /^Choose Date option 1/, selected: true })).toBeTruthy();
      expect(screen.getByRole('radio', { name: /^Choose Date option 2/, selected: false })).toBeTruthy();
      expect(screen.getByRole('radio', { name: /^Choose Place option 1: The Café/, selected: true })).toBeTruthy();
      expect(screen.getByRole('radio', { name: /^Choose Place option 2: Thai House/, selected: false })).toBeTruthy();
      expect(screen.getByText('2 votes')).toBeTruthy();
      expect(screen.getByText('1 vote')).toBeTruthy();
    });

    it('lets the host override the chosen date and place, keeping every option and its id', async () => {
      mockApi.getEvent.mockResolvedValue(polled(true));
      mockApi.editPlan.mockResolvedValue(detail());
      render(<EditEvent />);
      fireEvent.press(await screen.findByRole('radio', { name: /^Choose Date option 2/ }));
      fireEvent.press(screen.getByRole('radio', { name: /^Choose Place option 2/ }));
      expect(screen.getByRole('radio', { name: /^Choose Date option 2/, selected: true })).toBeTruthy();
      expect(screen.getByRole('radio', { name: /^Choose Date option 1/, selected: false })).toBeTruthy();
      await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Save changes' })));
      expect(mockApi.editPlan.mock.calls[0]![0]).toMatchObject({
        dates: [{ id: D1 }, { id: D2 }],
        dateSelected: 1,
        places: [{ id: P1 }, { id: P2 }],
        placeSelected: 1,
        resendDates: false,
        resendPlaces: false,
      });
    });

    it('leaves nothing selected when the chosen one is tapped again', async () => {
      mockApi.getEvent.mockResolvedValue(polled(false));
      mockApi.editPlan.mockResolvedValue(detail());
      render(<EditEvent />);
      fireEvent.press(await screen.findByRole('radio', { name: /^Choose Date option 1/ }));
      await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Save changes' })));
      expect(mockApi.editPlan.mock.calls[0]![0]).toMatchObject({ dateSelected: null, placeSelected: 0 });
    });

    it('sends the poll again with a deadline when a date is added to a closed poll, and keeps the votes by id', async () => {
      mockApi.getEvent.mockResolvedValue(polled(true));
      mockApi.editPlan.mockResolvedValue(detail());
      render(<EditEvent />);
      fireEvent.press(await screen.findByRole('button', { name: 'Add another date' }));
      expect(screen.getByText('Add a date')).toBeTruthy();
      fireEvent.press(screen.getByRole('button', { name: 'Save' }));
      expect(screen.getByRole('button', { name: /^Date option 3/ })).toBeTruthy();
      expect(screen.getByText('Voting closes')).toBeTruthy();
      await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Save and send poll' })));
      const sent = mockApi.editPlan.mock.calls[0]![0];
      expect(sent).toMatchObject({ dates: [{ id: D1 }, { id: D2 }, { id: null, date: '2030-03-04' }], dateSelected: 0, resendDates: true, resendPlaces: false });
      expect(sent.pollCloses).toEqual(expect.any(String));
    });

    it('keeps an open poll as it is when a date is added, unless the host sends it again', async () => {
      mockApi.getEvent.mockResolvedValue(polled(false, null));
      mockApi.editPlan.mockResolvedValue(detail());
      render(<EditEvent />);
      fireEvent.press(await screen.findByRole('button', { name: 'Add another date' }));
      fireEvent.press(screen.getByRole('button', { name: 'Save' }));
      expect(screen.queryByText('Voting closes')).toBeNull();
      fireEvent.press(within(screen.getByLabelText('Date poll')).getByRole('radio', { name: 'Send poll again' }));
      expect(screen.getByText('Voting closes')).toBeTruthy();
      fireEvent.press(within(screen.getByLabelText('Date poll')).getByRole('radio', { name: 'Keep voting as is' }));
      await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Save changes' })));
      expect(mockApi.editPlan.mock.calls[0]![0]).toMatchObject({ resendDates: false, pollCloses: null });
    });

    it('asks before deleting an option with votes, and says they are lost', async () => {
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
      mockApi.getEvent.mockResolvedValue(polled(true));
      mockApi.editPlan.mockResolvedValue(detail());
      render(<EditEvent />);
      fireEvent(await screen.findByRole('button', { name: /^Date option 1/ }), 'accessibilityAction', { nativeEvent: { actionName: 'delete' } });
      expect(alert).toHaveBeenCalledWith('Delete this date?', '2 votes for it will be lost.', expect.any(Array));
      expect(screen.getByRole('button', { name: /^Date option 1/ })).toBeTruthy();
      const buttons = alert.mock.calls[0]![2]!;
      act(() => buttons.find((b) => b.text === 'Delete')!.onPress!());
      expect(screen.queryByText('2 votes')).toBeNull();
      // One date is left, so it is the selected one.
      await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Save changes' })));
      expect(mockApi.editPlan.mock.calls[0]![0]).toMatchObject({ dates: [{ id: D2 }], dateSelected: 0 });
      alert.mockRestore();
    });

    it('deletes an option nobody voted for without asking', async () => {
      const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
      mockApi.getEvent.mockResolvedValue(
        detail({
          polls: [
            { id: '00000000-0000-4000-8000-0000000000b2', kind: 'place', closed: true, closesAt: null, options: [placeOption(P1, 'The Café', { chosen: true }), placeOption(P2, 'Thai House')] },
          ],
        }),
      );
      render(<EditEvent />);
      fireEvent(await screen.findByRole('button', { name: /^Place option 2/ }), 'accessibilityAction', { nativeEvent: { actionName: 'delete' } });
      expect(alert).not.toHaveBeenCalled();
      expect(screen.queryByRole('button', { name: /^Place option 2/ })).toBeNull();
      alert.mockRestore();
    });
  });

  it('can not save a plan with no place', async () => {
    mockApi.getEvent.mockResolvedValue(detail({ place: null, placeOpen: true }));
    render(<EditEvent />);
    fireEvent.press(await screen.findByRole('button', { name: 'Add a place' }));
    fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Save changes' })));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a place for the event.');
    expect(mockApi.editPlan).not.toHaveBeenCalled();
  });

  it('keeps one date and one place for a repeating plan', async () => {
    mockApi.getEvent.mockResolvedValue(detail({ series: { id: 's', frequency: 'weekly', number: 2, count: 4 } }));
    render(<EditEvent />);
    await screen.findByRole('button', { name: /^Date option 1/ });
    expect(screen.queryByRole('button', { name: 'Add another date' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add another place' })).toBeNull();
  });

  it('still lets an existing online plan change its link', async () => {
    mockApi.getEvent.mockResolvedValue(detail({ locationKind: 'online', place: null, link: 'https://meet.example.test/x' }));
    mockApi.editPlan.mockResolvedValue(detail());
    render(<EditEvent />);
    fireEvent.changeText(await screen.findByLabelText('Link'), 'https://meet.example.test/y');
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Save changes' })));
    expect(mockApi.editPlan.mock.calls[0]![0]).toMatchObject({ locationKind: 'online', places: [], link: 'https://meet.example.test/y' });
  });
});
