import * as SecureStore from 'expo-secure-store';

// A Supabase session is larger than the ~2 KB the iOS keychain reliably accepts per item,
// so values are split into chunks. A count entry is written last, making a torn write read as "no session".
const CHUNK = 1800;
const options: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };
const countKey = (key: string) => `${key}.n`;
const chunkKey = (key: string, i: number) => `${key}.${i}`;

export const secureStorage = {
  async getItem(key: string): Promise<string | null> {
    const count = Number(await SecureStore.getItemAsync(countKey(key), options));
    if (!Number.isInteger(count) || count < 1) return null;
    const parts: string[] = [];
    for (let i = 0; i < count; i += 1) {
      const part = await SecureStore.getItemAsync(chunkKey(key, i), options);
      if (part === null) return null;
      parts.push(part);
    }
    return parts.join('');
  },

  async setItem(key: string, value: string): Promise<void> {
    const previous = Number(await SecureStore.getItemAsync(countKey(key), options)) || 0;
    const parts = value.match(new RegExp(`[\\s\\S]{1,${CHUNK}}`, 'g')) ?? [''];
    for (let i = 0; i < parts.length; i += 1) await SecureStore.setItemAsync(chunkKey(key, i), parts[i]!, options);
    await SecureStore.setItemAsync(countKey(key), String(parts.length), options);
    for (let i = parts.length; i < previous; i += 1) await SecureStore.deleteItemAsync(chunkKey(key, i), options);
  },

  async removeItem(key: string): Promise<void> {
    const count = Number(await SecureStore.getItemAsync(countKey(key), options)) || 0;
    await SecureStore.deleteItemAsync(countKey(key), options);
    for (let i = 0; i < count; i += 1) await SecureStore.deleteItemAsync(chunkKey(key, i), options);
  },
};
