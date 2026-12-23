import { installCrypto } from '@/lib/crypto-polyfill';

jest.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  digest: jest.fn(async () => new Uint8Array([1, 2, 3]).buffer),
  getRandomValues: jest.fn((a: Uint8Array) => a),
  randomUUID: jest.fn(() => '00000000-0000-4000-8000-000000000000'),
}));

describe('installCrypto', () => {
  it('adds WebCrypto digest and random helpers when the runtime has none', async () => {
    const target = {} as typeof globalThis;
    installCrypto(target);
    expect(target.crypto.randomUUID()).toHaveLength(36);
    expect(new Uint8Array(await target.crypto.subtle.digest('SHA-256', new Uint8Array([9])))).toEqual(new Uint8Array([1, 2, 3]));
    await expect(Promise.resolve().then(() => target.crypto.subtle.digest('SHA-512', new Uint8Array()))).rejects.toThrow('Unsupported');
  });

  it('leaves a complete runtime crypto alone', () => {
    const complete = { subtle: {}, getRandomValues: jest.fn(), randomUUID: jest.fn() };
    const target = { crypto: complete } as unknown as typeof globalThis;
    installCrypto(target);
    expect(target.crypto).toBe(complete);
  });
});
