/**
 * TCK-3351 (P277.03) — un retour que ce navigateur n'a pas demandé n'atteint pas l'API et n'ouvre aucune session. La
 * vraie `lib/auth` tourne ici ; seul le réseau est doublé.
 */
import { act, render, waitFor } from '@testing-library/react';
import { Suspense } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { oauthRedirect } from '@/lib/auth';
import { doublerLApi } from '@/test/api-simulee';
import { withIntl } from '@/test/intl';

const replaceMock = vi.fn();
const openSessionMock = vi.fn();
let searchParams = new URLSearchParams();
vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ openSession: openSessionMock, refreshUser: vi.fn().mockResolvedValue(undefined) }),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceMock }),
  useSearchParams: () => searchParams,
}));

const { default: OAuthCallbackPage } = await import('../oauth/[provider]/callback/page');
const api = doublerLApi();
const RETOUR = '/api/auth/oauth/retour';
const RAPPEL = '/api/auth/oauth/google/callback';

async function revenir(): Promise<string> {
  await act(async () => {
    render(withIntl(<Suspense><OAuthCallbackPage params={Promise.resolve({ provider: 'google' })} /></Suspense>));
  });
  await waitFor(() => expect(replaceMock).toHaveBeenCalledTimes(1));
  await api.auRepos();
  return replaceMock.mock.calls[0]![0] as string;
}

beforeEach(() => {
  replaceMock.mockReset();
  openSessionMock.mockReset().mockResolvedValue(undefined);
  window.sessionStorage.clear();
  searchParams = new URLSearchParams({ code: 'c', state: 's' });
});

describe('retour d\'un fournisseur', () => {
  it('non reconnu : la connexion avec `oauth_invalid`, aucun appel à l\'API, aucune session', async () => {
    api.sur('POST', RETOUR, { reconnu: false });
    expect(await revenir()).toBe('/auth/login?error=oauth_invalid');
    expect(api.appels(RAPPEL)).toEqual([]);
    expect(openSessionMock).not.toHaveBeenCalled();
  });

  it('reconnu : la session s\'ouvre', async () => {
    api.sur('POST', RETOUR, { reconnu: true });
    api.sur('GET', RAPPEL, { data: { token: 't', user: { id: 1 }, expires_at: '2026-12-31T00:00:00Z' } });
    expect(await revenir()).toMatch(/^\/onboarding\/intention/);
    expect(api.appels(RETOUR)[0].corps).toEqual({ provider: 'google', state: 's' });
    expect(openSessionMock).toHaveBeenCalledTimes(1);
  });

  it('annulé chez le fournisseur : l\'empreinte du départ s\'efface', async () => {
    searchParams = new URLSearchParams({ error: 'access_denied', state: 's' });
    api.sur('POST', RETOUR, { reconnu: false });
    expect(await revenir()).toBe('/auth/login?error=oauth_invalid');
    expect(api.appels(RETOUR)).toHaveLength(1);
    expect(api.appels(RAPPEL)).toEqual([]);
  });
});

describe('départ chez un fournisseur', () => {
  it('dépose le state du lien rendu par l\'API avant de quitter le site', async () => {
    api.sur('GET', '/api/auth/oauth/google/redirect', { data: { redirect_url: 'https://fournisseur.example/o?client_id=1&state=abc' } });
    api.sur('POST', '/api/auth/oauth/depart', {});
    expect(await oauthRedirect('google')).toEqual({ redirect_url: 'https://fournisseur.example/o?client_id=1&state=abc' });
    expect(api.appels('/api/auth/oauth/depart')[0].corps).toEqual({ provider: 'google', state: 'abc' });
  });

  it('un lien sans state ne mène nulle part', async () => {
    api.sur('GET', '/api/auth/oauth/google/redirect', { data: { redirect_url: 'https://fournisseur.example/o' } });
    await expect(oauthRedirect('google')).rejects.toThrow();
  });
});
