import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { Suspense } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CLE_INTENTION_OAUTH } from '@/components/auth/intention-oauth';
import { doublerLApi } from '@/test/api-simulee';
import { navigationDeTest } from '@/test/navigation-url';
import { rendre } from '@/test/rendu';

import OAuthCallbackPage from '../oauth/[provider]/callback/page';

/**
 * TCK-3996 (P340.07) — un défi de connexion mort retire la saisie et propose « Se reconnecter » ; la page demandée avant Google
 * suit jusqu'à la connexion, filtrée, et n'est jamais ouverte sans session.
 */
vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);

const api = doublerLApi();
const SECOND_FACTEUR = '/api/auth/oauth/2fa';
const RESERVATION = '/fr/bookings?property=bien-7&debut=2026-12-13&fin=2026-12-16';
const VERS_LA_RESERVATION = `redirect=${encodeURIComponent(RESERVATION)}`;

beforeEach(() => {
  window.sessionStorage.clear();
  window.sessionStorage.setItem(CLE_INTENTION_OAUTH, RESERVATION);
  api.sur('POST', '/api/auth/oauth/retour', { reconnu: true });
  api.sur('GET', '/api/auth/oauth/google/callback', { data: { requires_2fa: true, challenge: 'defi-1' } });
});

async function revenir(url = 'code=c&state=s') {
  const params = Promise.resolve({ provider: 'google' });
  await act(async () => {
    rendre(<Suspense><OAuthCallbackPage params={params} /></Suspense>, { compte: null, url });
  });
}
async function saisir(code: string) {
  fireEvent.change(await screen.findByLabelText('Code à 6 chiffres'), { target: { value: code } });
  fireEvent.click(screen.getByRole('button', { name: 'Vérifier' }));
}
const arrivee = async () => {
  await waitFor(() => expect(navigationDeTest.replace).toHaveBeenCalledTimes(1));
  return navigationDeTest.replace.mock.calls[0]![0];
};

describe('TCK-3996 — le défi de connexion', () => {
  it('expiré ou déjà servi : plus de saisie, plus d’envoi, et « Se reconnecter » garde la réservation', async () => {
    api.refuser('POST', SECOND_FACTEUR, 422, { code: 'oauth_challenge_invalid', message: 'Ce défi de connexion a expiré ou a déjà servi. Reconnectez-vous.' });
    await revenir();
    await saisir('123456');

    expect(await screen.findByRole('alert')).toHaveTextContent('a expiré ou a déjà servi');
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Vérifier' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Utiliser un code de récupération' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Se reconnecter' }));

    expect(await arrivee()).toBe(`/auth/login?${VERS_LA_RESERVATION}`);
    expect(api.appels(SECOND_FACTEUR)).toHaveLength(1);
  });

  it.each([
    ['un code faux', 401, { requires_2fa: true, message: 'Code invalide.' }],
    ['trop d’essais', 429, { message: 'Too Many Attempts.' }],
    ['un autre 422', 422, { code: 'validation.failed', message: 'Non' }],
    ['une panne', 500, { message: 'Server Error' }],
  ])('%s garde la saisie', async (_nom, statut, corps) => {
    api.refuser('POST', SECOND_FACTEUR, statut, corps);
    await revenir();
    await saisir('000000');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByLabelText('Code à 6 chiffres')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Se reconnecter' })).not.toBeInTheDocument();
  });

  it('« Annuler » mène à la connexion avec la page demandée', async () => {
    await revenir();
    fireEvent.click(await screen.findByRole('button', { name: 'Annuler' }));
    expect(await arrivee()).toBe(`/auth/login?${VERS_LA_RESERVATION}`);
  });
});

describe('TCK-3996 — un échec chez Google', () => {
  it('garde la page demandée, à côté de la cause', async () => {
    api.refuser('GET', '/api/auth/oauth/google/callback', 422, { code: 'auth.oauth_state_invalid', message: 'Expirée' });
    await revenir();
    expect(await arrivee()).toBe(`/auth/login?error=oauth_expired&${VERS_LA_RESERVATION}`);
  });

  it('aller-retour annulé : la connexion, jamais la page mémorisée elle-même', async () => {
    await revenir('error=access_denied');
    expect(await arrivee()).toBe(`/auth/login?error=oauth_invalid&${VERS_LA_RESERVATION}`);
  });

  it.each(['//ailleurs.example/x', 'https://ailleurs.example', '/\\ailleurs.example', '/..//ailleurs.example'])('adresse externe mémorisée (%s) : ignorée', async (adresse) => {
    window.sessionStorage.setItem(CLE_INTENTION_OAUTH, adresse);
    await revenir('error=access_denied');
    expect(await arrivee()).toBe('/auth/login?error=oauth_invalid');
  });
});
