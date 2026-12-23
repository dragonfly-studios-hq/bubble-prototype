import { completeSignIn } from '@/auth/callback';
import { extractInviteToken, parseInviteToken } from '@/auth/invite';

jest.mock('expo-secure-store', () => ({}));

const clientWith = (error: { message: string } | null = null) => ({
  auth: { exchangeCodeForSession: jest.fn(async () => ({ error })) },
});

describe('completeSignIn', () => {
  it('exchanges the code from the link', async () => {
    const client = clientWith();
    expect(await completeSignIn(client, { code: 'abc' })).toEqual({ ok: true });
    expect(client.auth.exchangeCodeForSession).toHaveBeenCalledWith('abc');
  });

  it('exchanges a one-time code only once, even if the screen mounts twice', async () => {
    const client = clientWith();
    await Promise.all([completeSignIn(client, { code: 'twice' }), completeSignIn(client, { code: 'twice' })]);
    expect(client.auth.exchangeCodeForSession).toHaveBeenCalledTimes(1);
  });

  it('explains expired or cross-device links without exposing provider details', async () => {
    const result = await completeSignIn(clientWith({ message: 'PKCE code verifier not found in storage' }), { code: 'old' });
    expect(result).toMatchObject({ ok: false, message: expect.stringContaining('expired or was opened on a different device') });
  });

  it('reports provider errors and incomplete links without calling the server', async () => {
    const client = clientWith();
    expect(await completeSignIn(client, { error_description: 'Email link is invalid or has expired' })).toEqual({
      ok: false,
      message: 'Email link is invalid or has expired',
    });
    expect(await completeSignIn(client, {})).toMatchObject({ ok: false });
    expect(client.auth.exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it('reports a network failure', async () => {
    const client = { auth: { exchangeCodeForSession: jest.fn(async () => Promise.reject(new TypeError('fetch failed'))) } };
    expect(await completeSignIn(client, { code: 'offline' })).toMatchObject({ ok: false, message: expect.stringContaining('connection') });
  });
});

describe('parseInviteToken', () => {
  const token = 'a1'.repeat(32);
  it('accepts the 64-character tokens the server issues', () => {
    expect(parseInviteToken(token)).toBe(token);
    expect(parseInviteToken([token.toUpperCase()])).toBe(token);
  });
  it('rejects anything else', () => {
    for (const bad of [undefined, '', 'short', token + 'a', `${token.slice(1)}!`, '../../etc']) {
      expect(parseInviteToken(bad)).toBeNull();
    }
  });
});

describe('extractInviteToken', () => {
  const token = 'ab'.repeat(32);
  it('finds the token in a link, a forwarded message or on its own', () => {
    expect(extractInviteToken(`bubble://invite/${token}`)).toBe(token);
    expect(extractInviteToken(`Join Brunch on Bubbles: bubble://invite/${token.toUpperCase()} see you`)).toBe(token);
    expect(extractInviteToken(`  ${token}\n`)).toBe(token);
  });
  it('ignores text that is not a whole 64-character token', () => {
    expect(extractInviteToken('hello')).toBeNull();
    expect(extractInviteToken('ab'.repeat(31))).toBeNull();
    expect(extractInviteToken('ab'.repeat(33))).toBeNull();
  });
});
