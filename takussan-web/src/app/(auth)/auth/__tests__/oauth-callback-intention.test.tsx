/**
 * TCK-589 — le retour OAuth rend l'intention posée au départ quand l'URL de rappel n'en porte pas
 * (le fournisseur ne rappelle qu'avec `code` et `state`).
 *
 * P296.02 (TCK-3508) — et un refus de l'API garde sa cause, par un code d'une liste fermée.
 */
import { act, render, waitFor } from '@testing-library/react';
import { Suspense } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from '@/lib/api';
import { withIntl } from '@/test/intl';
import { CLE_INTENTION_OAUTH } from '@/components/auth/intention-oauth';

const replaceMock = vi.fn();
const oauthCallbackMock = vi.fn();
const openSessionMock = vi.fn();
let searchParams = new URLSearchParams();

vi.mock('@/lib/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth')>()),
  oauthCallback: (...args: unknown[]) => oauthCallbackMock(...args),
}));
vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ openSession: openSessionMock, refreshUser: vi.fn().mockResolvedValue(undefined) }),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceMock }),
  useSearchParams: () => searchParams,
}));

const { default: OAuthCallbackPage } = await import('../oauth/[provider]/callback/page');

async function revenir(): Promise<string> {
  const params = Promise.resolve({ provider: 'google' });
  await act(async () => {
    render(withIntl(<Suspense><OAuthCallbackPage params={params} /></Suspense>));
  });
  await waitFor(() => expect(replaceMock).toHaveBeenCalledTimes(1));
  return replaceMock.mock.calls[0]![0] as string;
}

beforeEach(() => {
  replaceMock.mockReset();
  openSessionMock.mockReset();
  openSessionMock.mockResolvedValue(undefined);
  oauthCallbackMock.mockReset();
  oauthCallbackMock.mockResolvedValue({ token: 't', user: { id: 1 }, expires_at: '2026-11-06T12:00:00Z' });
  window.sessionStorage.clear();
  searchParams = new URLSearchParams({ code: 'c', state: 's' });
});

describe('retour OAuth et intention d’origine', () => {
  it('sans redirect dans l’URL, reprend l’intention mémorisée puis l’oublie', async () => {
    window.sessionStorage.setItem(CLE_INTENTION_OAUTH, '/properties/x?action=reserver');
    expect(await revenir()).toBe(
      `/onboarding/intention?redirect=${encodeURIComponent('/properties/x?action=reserver')}`,
    );
    expect(openSessionMock).toHaveBeenCalledWith('t', { id: 1 }, '2026-11-06T12:00:00Z');
    expect(window.sessionStorage.getItem(CLE_INTENTION_OAUTH)).toBeNull();
  });

  it('sans intention nulle part : /app, comme avant', async () => {
    expect(await revenir()).toBe(`/onboarding/intention?redirect=${encodeURIComponent('/app')}`);
  });
});

describe('un refus de l’API garde sa cause (P296.02, TCK-3508)', () => {
  const REFUS = [
    ['compte bloqué', new ApiError(403, { code: 'account_blocked', message: 'Bloqué' }), 'oauth_blocked'],
    ['maintenance', new ApiError(503, { code: 'maintenance.in_progress', message: 'Maintenance' }), 'oauth_maintenance'],
    ['débit dépassé', new ApiError(429, { message: 'Too Many Attempts.' }), 'oauth_throttled'],
    ['code refusé par le fournisseur (P296.08)', new ApiError(422, { code: 'auth.oauth_state_invalid', message: 'Expirée' }), 'oauth_expired'],
    ['fournisseur en panne (P296.08)', new ApiError(502, { code: 'http.bad_gateway', message: 'Panne' }), 'oauth_unavailable'],
    ['autre 422', new ApiError(422, { code: 'auth.oauth_not_configured', message: 'Non' }), 'oauth_failed'],
    ['autre 403', new ApiError(403, { code: 'autre', message: 'Non' }), 'oauth_failed'],
    ['autre 503', new ApiError(503, null), 'oauth_failed'],
    ['adresse déjà prise (P296.01)', new ApiError(409, { code: 'auth.oauth_email_taken', message: 'Prise' }), 'oauth_email_taken'],
    ['autre 409', new ApiError(409, { message: 'Conflit' }), 'oauth_failed'],
    ['réseau', new TypeError('Failed to fetch'), 'oauth_unknown'],
  ] as const;

  it.each(REFUS)('%s → la connexion', async (_nom, erreur, code) => {
    oauthCallbackMock.mockRejectedValue(erreur);
    expect(await revenir()).toBe(`/auth/login?error=${code}`);
  });

  it.each(REFUS)('%s → /publish, par une constante', async (_nom, erreur, code) => {
    oauthCallbackMock.mockRejectedValue(erreur);
    window.sessionStorage.setItem(CLE_INTENTION_OAUTH, '/publish?reprise=compte&next=//ailleurs.example');
    const reprise = ['oauth_failed', 'oauth_unknown'].includes(code) ? 'echec' : code;
    expect(await revenir()).toBe(`/publish?reprise=${reprise}`);
  });
});
