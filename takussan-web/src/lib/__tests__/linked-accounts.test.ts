import { afterEach, describe, expect, it, vi } from 'vitest';

import { comptesLies, detacherLeCompte, envoyerLeCodeDeLiaison, finirDeLier, partirLier } from '../linked-accounts';

/** P296.06 (TCK-3602) — les cinq appels de « Comptes connectés », préfixe `/api` compris. */
afterEach(() => vi.unstubAllGlobals());

describe('linked-accounts', () => {
  it('appelle les routes de l’API avec le jeton, la preuve et le `state`', async () => {
    const appels: string[] = [];
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer jeton');
      appels.push(`${init?.method ?? 'GET'} ${new URL(url).pathname} ${init?.body ?? ''}`.trim());
      return new Response(JSON.stringify({ data: { redirect_url: 'https://google.test' }, otp_preview: '123456' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    await comptesLies('jeton');
    expect(await envoyerLeCodeDeLiaison('jeton')).toEqual({ codeApercu: '123456' });
    expect(await partirLier('jeton', 'google', { code: '123456' })).toEqual({ redirect_url: 'https://google.test' });
    await finirDeLier('jeton', 'google', 'abc', 'xyz');
    await detacherLeCompte('jeton', 'facebook', { current_password: 'secret' });

    expect(appels).toEqual([
      'GET /api/auth/me/linked-accounts',
      'POST /api/auth/me/linked-accounts/code',
      'POST /api/auth/me/linked-accounts/google/redirect {"code":"123456"}',
      'POST /api/auth/me/linked-accounts/google {"code":"abc","state":"xyz"}',
      'DELETE /api/auth/me/linked-accounts/facebook {"current_password":"secret"}',
    ]);
  });
});
