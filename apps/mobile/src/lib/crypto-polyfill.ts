import * as ExpoCrypto from 'expo-crypto';

// Supabase falls back to an unhashed ("plain") PKCE challenge when WebCrypto is missing, and
// request IDs need random values. Fill only what the runtime lacks, using native implementations.
export function installCrypto(target: typeof globalThis = globalThis) {
  const existing = target.crypto as Partial<Crypto> | undefined;
  if (existing?.subtle && existing.getRandomValues && existing.randomUUID) return;
  const subtle = existing?.subtle ?? {
    digest: (algorithm: string | { name: string }, data: BufferSource) => {
      const name = typeof algorithm === 'string' ? algorithm : algorithm.name;
      if (name.toUpperCase().replace('-', '') !== 'SHA256') throw new Error(`Unsupported digest: ${name}`);
      return ExpoCrypto.digest(ExpoCrypto.CryptoDigestAlgorithm.SHA256, data);
    },
  };
  const patched = {
    getRandomValues: existing?.getRandomValues?.bind(existing) ?? ExpoCrypto.getRandomValues,
    randomUUID: existing?.randomUUID?.bind(existing) ?? ExpoCrypto.randomUUID,
    subtle,
  };
  Object.defineProperty(target, 'crypto', { value: patched, configurable: true, writable: true });
}
