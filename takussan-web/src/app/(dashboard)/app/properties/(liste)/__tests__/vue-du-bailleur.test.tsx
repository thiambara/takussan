import { screen } from '@testing-library/react';
import type React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { doublerLApi } from '@/test/api-simulee';
import * as comptes from '@/test/bailleurs-doubles';
import { rendre } from '@/test/rendu';
import type { User } from '@/types/user';

/** « Biens » dans l'espace de bailleur : « Mes biens », la liste et ses comptes bornés à ses biens. */
const moi = vi.hoisted(() => ({ user: null as unknown, agence: 'standard' }));
const recus = vi.hoisted(() => ({ filtres: [] as Record<string, unknown>[] }));
const bailleurs = vi.hoisted(() => vi.fn());
vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('@/app/actions/auth', () => ({ getMeAction: async () => moi.user }));
vi.mock('@/app/actions/dashboard-properties', () => ({ fetchListingQuotaAction: async () => null }));
vi.mock('@/lib/session', () => ({ getToken: async () => 'jeton' }));
vi.mock('@/lib/access/server-guards', () => ({ resolveAgencyOrNull: async () => ({ id: 7, kind: moi.agence }) }));
vi.mock('@/lib/biens/mode-memorise', () => ({ modeMemoriseDesBiens: async () => undefined }));
vi.mock('@/lib/biens/bailleurs-du-filtre', () => ({ fetchBailleursDuFiltre: bailleurs }));
vi.mock('@/lib/biens/responsables-du-lot', () => ({ fetchResponsablesDuLot: async () => [] }));
vi.mock('@/lib/queries/offre', () => ({ fetchAbonnement: async () => null }));
vi.mock('@/components/property-dashboard/PropertyList', () => ({ PropertyList: () => null }));
vi.mock('@/components/property-dashboard/PropertyListFilters', () => ({
  PropertyListFilters: (props: Record<string, unknown> & { children?: React.ReactNode }) => {
    recus.filtres.push(props);
    return <>{props.children}</>;
  },
}));

import Page, { generateMetadata } from '../page';

const RESUME = { total: 2, occupied: 1, vacant: 1, for_sale: 0, notice: 0, rent_late: 0, online: 0, pending_validation: 0, drafts: 0, offline: 2, sold_or_rented: 0, archived: 0 };
const api = doublerLApi()
  .sur('GET', '/api/properties', { data: [], meta: { current_page: 1, last_page: 1, per_page: 20, total: 0 } })
  .sur('GET', '/api/properties/portfolio-summary', { data: RESUME });

async function ouvrir(user: User, params: Record<string, string> = {}) {
  moi.user = user;
  rendre(await Page({ searchParams: Promise.resolve(params) }), { compte: { utilisateur: user as never }, url: '' });
  await api.auRepos();
}

const portees = () => ['/api/properties', '/api/properties/portfolio-summary'].map((c) => api.appels(c).map((a) => a.requete.get('filter[as_landlord]')));

beforeEach(() => {
  moi.agence = 'standard';
  recus.filtres = [];
  bailleurs.mockReset().mockResolvedValue([{ id: 40, name: 'Mouhamed Sène' }]);
});

describe('« Biens » d’un compte aussi bailleur', () => {
  it.each(['gestion', 'annonces'])('dans son espace de bailleur, « Mes biens » et rien d’autre (mode %s)', async (mode) => {
    for (const user of [comptes.AGENT_EN_BAILLEUR, comptes.ADMIN_EN_BAILLEUR]) {
      api.oublierLesAppels();
      await ouvrir(user, { mode });
      expect(portees()).toEqual([['1'], ['1']]);
      expect(recus.filtres.at(-1)).toMatchObject({ basculeMesBiens: false, bailleurOptions: undefined });
      expect((await generateMetadata()).title).toBe('Mes biens');
    }
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(['Mes biens', 'Mes biens']);
    expect(bailleurs).not.toHaveBeenCalled();
  });

  it('sous le profil du personnel, et pour l’hôte, la liste de l’agence', async () => {
    for (const [user, agence] of [[comptes.AGENT_EN_AGENT, 'standard'], [comptes.ADMIN_EN_ADMIN, 'standard'], [comptes.ADMIN_EN_BAILLEUR, 'individual']] as const) {
      moi.agence = agence;
      api.oublierLesAppels();
      await ouvrir(user);
      expect(portees()).toEqual([[null], [null]]);
      expect(recus.filtres.at(-1)).toMatchObject({ basculeMesBiens: true, bailleurOptions: [{ id: 40 }] });
      expect((await generateMetadata()).title).toBe('Biens');
    }
  });

  it('le bailleur seul lit la même requête qu’avant', async () => {
    await ouvrir(comptes.BAILLEUR_SEUL);
    expect(portees()).toEqual([[null], [null]]);
  });
});
