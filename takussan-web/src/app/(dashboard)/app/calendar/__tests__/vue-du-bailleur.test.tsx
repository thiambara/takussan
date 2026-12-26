import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { doublerLApi } from '@/test/api-simulee';
import * as comptes from '@/test/bailleurs-doubles';
import { rendre } from '@/test/rendu';
import type { User } from '@/types/user';

/** L'agenda dans l'espace de bailleur : la vue du bailleur, et rien que ses biens, choix du bien compris. */
const moi = vi.hoisted(() => ({ user: null as unknown, agence: 'standard' }));
vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('@/app/actions/auth', () => ({ getMeAction: async () => moi.user }));
vi.mock('@/lib/session', () => ({ getToken: async () => 'jeton' }));
vi.mock('@/lib/access/server-guards', () => ({ resolveAgencyOrNull: async () => ({ id: 7, kind: moi.agence }) }));

import Page from '../page';

const api = doublerLApi().parDefaut({ data: [], meta: { current_page: 1, last_page: 1, per_page: 20, total: 0 } });

async function ouvrir(user: User, url = '') {
  moi.user = user;
  rendre(await Page(), { compte: { utilisateur: user as never }, url });
  await api.auRepos();
}

/** Ce que chaque lecture demande : `1`, ou rien. */
const portees = (chemin: string, cle: string) => [...new Set(api.appels(chemin).map((a) => a.requete.get(cle)))];

beforeEach(() => {
  moi.agence = 'standard';
});

describe('l’agenda d’un compte aussi bailleur', () => {
  it.each([
    ['l’agent', comptes.AGENT_EN_BAILLEUR],
    ['l’admin', comptes.ADMIN_EN_BAILLEUR],
  ])('%s, dans son espace de bailleur : ses biens seuls, sans les lectures du personnel', async (_, user) => {
    await ouvrir(user);
    expect(portees('/api/calendar', 'as_landlord')).toEqual(['1']);
    expect(portees('/api/calendar', 'mine')).toEqual([null]);
    expect(api.appels('/api/property-visits')).toEqual([]);
  });

  it('le compte des séjours du jour, lu à part, ne porte que sur ses biens', async () => {
    await ouvrir(comptes.AGENT_EN_BAILLEUR, 'types=visit');
    const types = api.appels('/api/calendar').map((a) => a.requete.getAll('types[]').join());
    expect(new Set(types)).toEqual(new Set(['visit', 'booking']));
    expect(portees('/api/calendar', 'as_landlord')).toEqual(['1']);
  });

  it('l’occupation et le filtre « Bien » ne proposent que ses biens', async () => {
    await ouvrir(comptes.AGENT_EN_BAILLEUR, 'mode=occupation');
    expect(portees('/api/calendar', 'as_landlord')).toEqual(['1']);
    expect(portees('/api/properties', 'filter[as_landlord]')).toEqual(['1']);
    const lues = api.appels('/api/properties').length;
    await userEvent.click(screen.getAllByRole('button', { name: /^Filtres/ })[0]!);
    await api.auRepos();
    expect(screen.queryByText('Mes rendez-vous')).toBeNull();
    expect(api.appels('/api/properties').length).toBeGreaterThan(lues);
    expect(portees('/api/properties', 'filter[as_landlord]')).toEqual(['1']);
  });

  it.each([
    ['l’agent', comptes.AGENT_EN_AGENT],
    ['l’admin', comptes.ADMIN_EN_ADMIN],
  ])('%s, sous son profil du personnel, garde l’agenda de l’agence', async (_, user) => {
    await ouvrir(user);
    expect(api.appels('/api/property-visits').length).toBeGreaterThan(0);
    expect(portees('/api/calendar', 'as_landlord')).toEqual([null]);
  });

  it('l’hôte et le bailleur seul lisent la même requête qu’avant', async () => {
    moi.agence = 'individual';
    await ouvrir(comptes.ADMIN_EN_BAILLEUR);
    await ouvrir(comptes.BAILLEUR_SEUL, 'mode=occupation');
    expect(portees('/api/calendar', 'as_landlord')).toEqual([null]);
    expect(portees('/api/properties', 'filter[as_landlord]')).toEqual([null]);
  });
});
