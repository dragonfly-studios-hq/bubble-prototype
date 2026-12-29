import * as SecureStore from 'expo-secure-store';

import { colors, plain } from '@/theme';

jest.mock('expo-secure-store', () => ({ getItem: jest.fn(() => null) }));

const get = jest.mocked(SecureStore.getItem);
const fresh = () => {
  let now = {} as typeof import('@/dark');
  jest.isolateModules(() => (now = jest.requireActual('@/dark')));
  return now.darkKey;
};

describe('dark color', () => {
  it('is burgundy until someone picks midnight', () => {
    expect(plain(colors.canvas, 'dark')).toBe('#4a0f22');
    expect(plain(colors.canvas, 'light')).toBe('#f8f6fa');
    expect(fresh()).toBe('burgundy');
    jest.requireMock<{ getItem: jest.Mock }>('expo-secure-store').getItem.mockReturnValue('midnight');
    get.mockReturnValue('midnight');
    expect(fresh()).toBe('midnight');
  });
});
