import * as SecureStore from 'expo-secure-store';

import { secureStorage } from '@/lib/secure-storage';

jest.mock('expo-secure-store', () => {
  const items = new Map<string, string>();
  return {
    AFTER_FIRST_UNLOCK: 'AFTER_FIRST_UNLOCK',
    __items: items,
    getItemAsync: jest.fn(async (k: string) => items.get(k) ?? null),
    setItemAsync: jest.fn(async (k: string, v: string) => void items.set(k, v)),
    deleteItemAsync: jest.fn(async (k: string) => void items.delete(k)),
  };
});

const items = (SecureStore as unknown as { __items: Map<string, string> }).__items;
beforeEach(() => items.clear());

describe('secureStorage', () => {
  it('round-trips a value larger than one keychain item, in small chunks', async () => {
    const session = JSON.stringify({ token: 'x'.repeat(5000), user: 'é🙂'.repeat(100) });
    await secureStorage.setItem('session', session);
    expect(await secureStorage.getItem('session')).toBe(session);
    expect([...items.values()].every((v) => v.length <= 1800)).toBe(true);
  });

  it('drops stale chunks when a smaller value replaces a larger one', async () => {
    await secureStorage.setItem('session', 'a'.repeat(6000));
    await secureStorage.setItem('session', 'short');
    expect(await secureStorage.getItem('session')).toBe('short');
    expect([...items.keys()].sort()).toEqual(['session.0', 'session.n']);
  });

  it('treats an incomplete write as no session', async () => {
    await secureStorage.setItem('session', 'a'.repeat(5000));
    items.delete('session.1');
    expect(await secureStorage.getItem('session')).toBeNull();
  });

  it('removes every chunk', async () => {
    await secureStorage.setItem('session', 'a'.repeat(5000));
    await secureStorage.removeItem('session');
    expect(items.size).toBe(0);
    expect(await secureStorage.getItem('session')).toBeNull();
  });
});
