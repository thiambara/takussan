import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MotDePasseOublie } from '@/components/auth/MotDePasseOublie';
import { CLE_INTENTION_OUBLI } from '@/components/auth/memoire-de-l-intention';
import { doublerLApi } from '@/test/api-simulee';
import { navigationDeTest } from '@/test/navigation-url';
import { rendre } from '@/test/rendu';

import ResetPasswordPage from '../reset-password/page';

/** TCK-3998 (P340.08, 1) — la page de départ de « Mot de passe oublié » survit au lien du message, dans ce navigateur, un jour. */
vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);

const api = doublerLApi();
const RESERVATION = '/fr/bookings?property=bien-7&debut=2026-12-13&fin=2026-12-16';
const DEPART = `redirect=${encodeURIComponent(RESERVATION)}&intention=reservation`;
const LIEN = 'token=t&email=awa%40orange.sn';

beforeEach(() => {
  window.localStorage.clear();
  api.sur('GET', '/api/auth/oauth/providers', { data: { phone_login: false } });
  api.sur('POST', '/api/auth/forgot-password', { message: 'ok' });
  api.sur('POST', '/api/auth/reset-password', { message: 'ok' });
});

async function demander(url: string) {
  rendre(<MotDePasseOublie />, { compte: null, url });
  fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'awa@orange.sn' } });
  fireEvent.click(screen.getByRole('button', { name: 'Envoyer le lien' }));
  await screen.findByRole('heading', { name: /Lien envoyé à/ });
  cleanup();
}
async function changer(url = LIEN) {
  await act(async () => {
    rendre(<ResetPasswordPage />, { compte: null, url });
  });
  for (const champ of document.querySelectorAll('input')) fireEvent.change(champ, { target: { value: 'motdepasse-9' } });
  fireEvent.submit(document.querySelector('form')!);
}
const arrivee = async () => {
  await waitFor(() => expect(navigationDeTest.push).toHaveBeenCalledTimes(1));
  return navigationDeTest.push.mock.calls[0]![0];
};

describe('TCK-3998 — la page de départ de « Mot de passe oublié »', () => {
  it('le nouveau mot de passe mène à la connexion, qui garde la réservation ; elle ne sert qu’une fois', async () => {
    await demander(DEPART);
    await changer();
    expect(await arrivee()).toBe(`/auth/login?${DEPART}&reset=1`);
    expect(window.localStorage.getItem(CLE_INTENTION_OUBLI)).toBeNull();
  });

  it('lien mort : la nouvelle demande garde la page', async () => {
    await demander(DEPART);
    api.refuser('POST', '/api/auth/reset-password', 422, { code: 'password_reset.invalid_link', message: 'Lien invalide' });
    await changer();
    expect(await screen.findByRole('link', { name: 'Demander un nouveau lien' })).toHaveAttribute('href', `/auth/forgot-password?${DEPART}`);
  });

  it.each([
    ['rien de mémorisé', null],
    ['adresse externe mémorisée', { redirect: '//ailleurs.example/x', action: 'reservation', le: Date.now() }],
    ['mémorisée il y a plus d’un jour', { redirect: RESERVATION, action: 'reservation', le: Date.now() - 25 * 3_600_000 }],
  ])('%s : la connexion seule', async (_nom, memoire) => {
    if (memoire) window.localStorage.setItem(CLE_INTENTION_OUBLI, JSON.stringify(memoire));
    await changer();
    expect(await arrivee()).toBe('/auth/login?reset=1');
  });

  it('une adresse externe n’est pas mémorisée au départ', async () => {
    await demander(`redirect=${encodeURIComponent('//ailleurs.example/x')}`);
    expect(window.localStorage.getItem(CLE_INTENTION_OUBLI)).toBeNull();
  });

  it('l’activation d’une agence garde son arrivée', async () => {
    await demander(DEPART);
    await changer(`${LIEN}&activation=1`);
    expect(await arrivee()).toBe(`/auth/login?reset=1&redirect=${encodeURIComponent('/onboarding/agency-admin')}`);
  });
});
