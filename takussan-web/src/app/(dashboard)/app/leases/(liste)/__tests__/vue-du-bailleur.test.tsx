import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { doublerLApi } from '@/test/api-simulee';
import * as comptes from '@/test/bailleurs-doubles';
import { rendre } from '@/test/rendu';
import type { User } from '@/types/user';

/** « Baux » dans l'espace de bailleur : la liste simple, bornée aux baux dont la personne est le bailleur. */
const moi = vi.hoisted(() => ({ user: null as unknown, agence: 'standard' }));
vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('@/app/actions/auth', () => ({ getMeAction: async () => moi.user }));
vi.mock('@/lib/session', () => ({ getToken: async () => 'jeton' }));
vi.mock('@/lib/access/server-guards', () => ({ resolveAgencyOrNull: async () => ({ id: 7, kind: moi.agence }) }));
vi.mock('@/lib/access/pages-admin-server', () => ({ capacitesDuProfilActif: async () => [] }));
vi.mock('@/components/leases/liste/ListeDesBauxDeLAgence', () => ({ ListeDesBauxDeLAgence: () => <div data-testid="file-de-l-agence" /> }));

import Page from '../page';

const api = doublerLApi().servir('baux', []);

async function ouvrir(user: User) {
  moi.user = user;
  rendre(await Page(), { compte: { utilisateur: user as never }, url: '' });
  await api.auRepos();
}

beforeEach(() => {
  moi.agence = 'standard';
});

describe('« Baux » d’un compte aussi bailleur', () => {
  it.each([
    ['l’agent', comptes.AGENT_EN_BAILLEUR],
    ['l’admin', comptes.ADMIN_EN_BAILLEUR],
  ])('%s, dans son espace de bailleur, lit ses baux de bailleur', async (_, user) => {
    api.servir('baux', [], { filtres: ['as_landlord'] });
    await ouvrir(user);
    expect(screen.queryByTestId('file-de-l-agence')).toBeNull();
    expect(screen.getAllByRole('link', { name: 'Nouveau bail' })[0]).toHaveAttribute('href', '/app/leases/new');
    expect(api.appels('/api/leases').map((a) => a.requete.get('filter[as_landlord]'))).toEqual(['1']);
  });

  it.each([
    ['l’agent', comptes.AGENT_EN_AGENT],
    ['l’admin', comptes.ADMIN_EN_ADMIN],
    ['l’agent seul', comptes.AGENT_SEUL],
  ])('%s, sous son profil du personnel, garde la file de l’agence', async (_, user) => {
    await ouvrir(user);
    expect(screen.getByTestId('file-de-l-agence')).toBeInTheDocument();
  });

  it('l’hôte garde la file', async () => {
    moi.agence = 'individual';
    await ouvrir(comptes.ADMIN_EN_BAILLEUR);
    expect(screen.getByTestId('file-de-l-agence')).toBeInTheDocument();
  });

  it('le bailleur seul lit la même requête qu’avant', async () => {
    await ouvrir(comptes.BAILLEUR_SEUL);
    expect(api.appels('/api/leases').map((a) => a.requete.has('filter[as_landlord]'))).toEqual([false]);
  });
});
