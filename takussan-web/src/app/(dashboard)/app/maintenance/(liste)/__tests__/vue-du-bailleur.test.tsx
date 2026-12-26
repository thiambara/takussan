import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { doublerLApi } from '@/test/api-simulee';
import * as comptes from '@/test/bailleurs-doubles';
import { rendre } from '@/test/rendu';
import type { User } from '@/types/user';

/** « Interventions » dans l'espace de bailleur : ses interventions, et « Tout voir » borné à ses biens. */
const moi = vi.hoisted(() => ({ user: null as unknown, agence: 'standard' }));
vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('@/app/actions/auth', () => ({ getMeAction: async () => moi.user }));
vi.mock('@/lib/session', () => ({
  getToken: async () => 'jeton',
  getActiveProfileId: async () => (moi.user as User).active_profile_id,
}));
vi.mock('@/lib/access/server-guards', () => ({ resolveAgencyOrNull: async () => ({ id: 7, kind: moi.agence }) }));
vi.mock('@/components/maintenance/acteurs/InterventionsDuBailleur', () => ({ InterventionsDuBailleur: () => <div data-testid="bailleur" /> }));
vi.mock('@/components/maintenance/files/InterventionsDeLAgence', () => ({ InterventionsDeLAgence: () => <div data-testid="files" /> }));

import Page from '../page';

const api = doublerLApi().sur('GET', '/api/maintenance-requests', { data: [], meta: { current_page: 1, last_page: 1, per_page: 20, total: 0 } });

async function ouvrir(user: User, params: Record<string, string> = {}) {
  moi.user = user;
  rendre(await Page({ searchParams: Promise.resolve(params) }), { compte: { utilisateur: user as never }, url: new URLSearchParams(params).toString() });
  await api.auRepos();
}

const demandes = () => api.appels('/api/maintenance-requests').map((a) => a.requete.get('filter[as_landlord]'));

beforeEach(() => {
  moi.agence = 'standard';
});

describe('« Interventions » d’un compte aussi bailleur', () => {
  it.each([
    ['l’agent', comptes.AGENT_EN_BAILLEUR],
    ['l’admin', comptes.ADMIN_EN_BAILLEUR],
  ])('%s, dans son espace de bailleur, ouvre ses interventions ; « Tout voir » reste sur ses biens', async (_, user) => {
    await ouvrir(user);
    expect(screen.getByTestId('bailleur')).toBeInTheDocument();
    expect(screen.queryByTestId('files')).toBeNull();
    await ouvrir(user, { status: 'open' });
    expect(demandes()).toEqual(['1']);
  });

  it.each([
    ['l’agent', comptes.AGENT_EN_AGENT],
    ['l’admin', comptes.ADMIN_EN_ADMIN],
    ['l’agent seul', comptes.AGENT_SEUL],
  ])('%s, sous son profil du personnel, garde les files', async (_, user) => {
    await ouvrir(user);
    expect(screen.getByTestId('files')).toBeInTheDocument();
  });

  it('l’hôte garde les files', async () => {
    moi.agence = 'individual';
    await ouvrir(comptes.ADMIN_EN_BAILLEUR);
    expect(screen.getByTestId('files')).toBeInTheDocument();
  });

  it('« Tout voir » du bailleur seul lit la même requête qu’avant', async () => {
    await ouvrir(comptes.BAILLEUR_SEUL, { status: 'open' });
    expect(demandes()).toEqual([null]);
  });
});
