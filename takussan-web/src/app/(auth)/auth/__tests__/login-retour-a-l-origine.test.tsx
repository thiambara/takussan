/**
 * Après la connexion, on revient à la page quittée — retour testeur du 2026-09-23 (TCK-568, M2).
 *
 * `/auth/login` suit `?redirect=` ; le lien « Connexion » l'y pose (`hrefConnexion`). Ces tests
 * éprouvent le bout « lecture » : la recherche filtrée est rendue telle quelle, et une destination
 * qui sortirait du site retombe sur `/app`.
 *
 * TCK-624 — la destination passe désormais par la porte unique `/onboarding/intention`, qui la
 * rend après avoir demandé ce qui manque (un prénom). Le contrat de ces tests ne change pas : la
 * destination portée est la recherche quittée, et rien de ce qui sortirait du site n'est porté.
 */
const porte = (destination?: string) =>
  destination ? `/onboarding/intention?redirect=${encodeURIComponent(destination)}` : '/onboarding/intention';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { withIntl } from '@/test/intl';

const pushMock = vi.fn();
const loginMock = vi.fn();
const openSessionMock = vi.fn();
let searchParams = new URLSearchParams();

vi.mock('@/lib/auth', () => ({
  login: (...args: unknown[]) => loginMock(...args),
  isTwoFactorChallenge: () => false,
}));

// Ces tests passent par la voie e-mail : le drapeau de la connexion par téléphone est éteint ici.
// Sans cette doublure, il était lu sur la VRAIE API (`/api/auth/oauth/providers`) — l'API locale
// de `./dev.sh` le rend actif, la page s'ouvrait sur le téléphone, et les cinq tests rougissaient
// sauf quand l'API refusait de répondre (limite de débit). La voie téléphone a ses propres tests
// (`connexion-par-telephone.test.tsx`).
vi.mock('@/lib/connexion-telephone', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/connexion-telephone')>()),
  connexionParTelephoneActive: async () => false,
}));

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ openSession: openSessionMock }),
}));


vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock }),
  useSearchParams: () => searchParams,
}));

const { FormulaireDeConnexion: LoginPage } = await import('../login/FormulaireDeConnexion');

async function seConnecter() {
  const user = userEvent.setup();
  render(withIntl(<LoginPage />));
  // TCK-4105 — la voie e-mail se charge quand on la montre.
  await screen.findByRole('tabpanel');
  await user.type(screen.getByLabelText('E-mail'), 'fa.diop@example.com');
  await user.type(screen.getByLabelText('Mot de passe'), 'secret123');
  await user.click(screen.getByRole('button', { name: 'Me connecter' }));
  await waitFor(() => expect(pushMock).toHaveBeenCalledTimes(1));
  return pushMock.mock.calls[0]![0] as string;
}

beforeEach(() => {
  pushMock.mockReset();
  loginMock.mockReset();
  openSessionMock.mockReset();
  loginMock.mockResolvedValue({ token: 'jeton', user: { id: 1 } });
  openSessionMock.mockResolvedValue(undefined);
});

describe('la destination après connexion', () => {
  it('rend la recherche quittée, filtres compris', async () => {
    searchParams = new URLSearchParams({ redirect: '/fr/properties?type=office&city=Dakar' });
    expect(await seConnecter()).toBe(porte('/fr/properties?type=office&city=Dakar'));
  });

  it('sans destination, l’espace personnel — comme avant', async () => {
    searchParams = new URLSearchParams();
    expect(await seConnecter()).toBe(porte());
  });

  it.each(['//evil.tld', '/\\evil.tld', 'https://evil.tld'])(
    'ne suit jamais %s hors du site',
    async (brute) => {
      searchParams = new URLSearchParams({ redirect: brute });
      expect(await seConnecter()).toBe(porte());
    },
  );
});
