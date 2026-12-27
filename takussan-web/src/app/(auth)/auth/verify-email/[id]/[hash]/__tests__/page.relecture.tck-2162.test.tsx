/**
 * La page du lien de vérification d'e-mail : elle n'écrit rien à son rendu (TCK-3184), le bouton confirme, et le
 * compte est relu après la confirmation (TCK-2162, P202.07 ; décision du porteur du 2026-10-24).
 */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useAuth } from '@/context/AuthContext';
import fr from '@/messages/fr.json';
import { doublerLApi } from '@/test/api-simulee';
import { COMPTE_DE_TEST, rendre } from '@/test/rendu';

const { getTokenMock } = vi.hoisted(() => ({ getTokenMock: vi.fn() }));
vi.mock('@/lib/session', () => ({ getToken: () => getTokenMock() }));

const { default: VerifyEmailHashPage } = await import('../page');

const T = fr.auth.verifyEmailLink;
const LIEN = '/api/auth/verify-email/7/abc';
const NON_VERIFIE = { ...COMPTE_DE_TEST.utilisateur, id: 7, email_verified_at: null };
const VERIFIEE_LE = '2026-10-24T10:00:00Z';
const api = doublerLApi();

function Lecteur() {
  const { user } = useAuth();
  return <p data-testid="verifie">{user?.email_verified_at ?? 'non vérifiée'}</p>;
}

async function monter(connecte: boolean) {
  getTokenMock.mockResolvedValue(connecte ? 'jeton' : undefined);
  const page = await VerifyEmailHashPage({
    params: Promise.resolve({ id: '7', hash: 'abc' }),
    searchParams: Promise.resolve({ expires: '1', signature: 'sig' }),
  });
  rendre(
    <>
      {page}
      <Lecteur />
    </>,
    { compte: connecte ? { utilisateur: NON_VERIFIE } : null },
  );
  await api.auRepos();
}

const confirmer = () => userEvent.setup().click(screen.getByRole('button', { name: T.confirmCta }));
const lecturesDuCompte = () => api.appels('/api/auth/me');

describe('le lien de vérification d’e-mail', () => {
  beforeEach(() => {
    getTokenMock.mockReset();
    api.sur('GET', '/api/auth/me', { ...NON_VERIFIE, email_verified_at: VERIFIEE_LE });
  });

  it.each([true, false])('rendre la page ne fait aucun appel (session : %s)', async (connecte) => {
    await monter(connecte);

    expect(screen.getByRole('heading', { level: 1, name: T.confirmTitle })).toBeInTheDocument();
    expect(api.appels(LIEN)).toEqual([]);
    expect(lecturesDuCompte()).toEqual([]);
  });

  it('connecté : le bouton envoie le lien signé en POST, puis le compte est relu', async () => {
    api.sur('POST', LIEN, { message: 'ok' });
    await monter(true);
    await confirmer();

    expect(await screen.findByRole('heading', { level: 1, name: T.successTitle })).toBeInTheDocument();
    const appels = api.appels(LIEN);
    expect(appels).toHaveLength(1);
    expect(appels[0].methode).toBe('POST');
    expect(appels[0].requete.toString()).toBe('expires=1&signature=sig');
    await waitFor(() => expect(screen.getByTestId('verifie')).toHaveTextContent(VERIFIEE_LE));
    expect(lecturesDuCompte()).toHaveLength(1);
    expect(screen.getByRole('link', { name: T.successCta })).toHaveAttribute('href', '/onboarding/intention');
  });

  it('TCK-624 — sans session : le lien se confirme, propose de se connecter, et ne relit rien', async () => {
    api.sur('POST', LIEN, { message: 'ok' });
    await monter(false);
    await confirmer();

    expect(await screen.findByRole('link', { name: T.successCtaSignedOut })).toHaveAttribute('href', '/auth/login');
    expect(lecturesDuCompte()).toEqual([]);
  });

  it('un lien refusé (403) propose d’en demander un nouveau, sans rien relire', async () => {
    api.refuser('POST', LIEN, 403, { message: 'Invalid signature.' });
    await monter(true);
    await confirmer();

    expect(await screen.findByRole('link', { name: T.failureCta })).toHaveAttribute('href', '/auth/verify-email');
    expect(lecturesDuCompte()).toEqual([]);
    expect(screen.getByTestId('verifie')).toHaveTextContent('non vérifiée');
  });

  it('une panne ne dit pas le lien mort : le message s’affiche, le bouton reste', async () => {
    api.refuser('POST', LIEN, 500, {});
    await monter(true);
    await confirmer();

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: T.confirmCta })).toBeEnabled();
    expect(screen.queryByText(T.failureTitle)).toBeNull();
  });
});
