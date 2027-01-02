import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * TCK-2596 (ADR-0096) — l'accueil de l'AGENT est « Ma journée » ; l'admin d'agence, le bailleur et le
 * client gardent le leur. Le rôle jugé est celui du profil ACTIF (`dashboard/me`), pas les rôles
 * globaux : un admin qui est aussi agent garde l'accueil de son profil actif. Le bandeau des
 * brouillons d'assistant reste en tête de la journée.
 */
const { ETAT } = vi.hoisted(() => ({
  ETAT: {
    user: { id: 3, roles: ['agent'] as string[], agency_id: 7 as number | null, first_name: 'Sokhna' },
    role: 'agent' as string,
  },
}));

vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
vi.mock('@/app/actions/auth', () => ({ getMeAction: async () => ETAT.user }));
vi.mock('@/app/actions/admin-agency', () => ({ fetchAgencyAction: async () => ({ ok: true, data: { id: 7, kind: 'standard', logo_url: 'x.png' } }) }));
vi.mock('@/lib/queries/dashboard-me', () => ({
  fetchDashboardMe: async () => ({ data: { role: ETAT.role, metrics: { properties_managed: 25, tasks_open: 10 }, sections: [] } }),
  aDesChiffres: () => true,
}));
vi.mock('@/components/journee/MaJournee', () => ({
  MaJournee: ({ chiffres, bandeau }: { chiffres: Record<string, unknown>; bandeau?: React.ReactNode }) => (
    <div data-testid="ma-journee" data-biens={String(chiffres.properties_managed)}>
      {bandeau}
    </div>
  ),
}));
vi.mock('@/components/accueil/BandeauMiseEnService', () => ({ BandeauMiseEnService: () => <div data-testid="mise-en-service" /> }));
vi.mock('@/lib/session', () => ({ getActiveProfileId: async () => null }));
vi.mock('@/lib/queries/kpis', () => ({ fetchKpisActifs: async () => [] }));
vi.mock('@/components/agency/BrandingBanner', () => ({ BrandingBanner: () => null }));
vi.mock('@/components/wizard/WizardDraftsBanner', () => ({ WizardDraftsBanner: () => <div data-testid="brouillons" /> }));
vi.mock('@/components/tenant/TenantOnboardingChecklistWidget', () => ({ TenantOnboardingChecklistWidget: () => <div data-testid="check-list" /> }));
vi.mock('@/components/accueil/locataire/LoyerDuLocataireAussi', () => ({ LoyerDuLocataireAussi: () => <div data-testid="loyer" /> }));
vi.mock('@/components/dashboard/DashboardEmpty', () => ({ DashboardEmpty: () => null }));
// TCK-2622 — les tuiles de l'ancien accueil vivent dans « Ce mois » ; les raccourcis sont retirés.
vi.mock('@/components/accueil/CeMois', () => ({ CeMois: () => <div data-testid="tuiles" /> }));
vi.mock('@/components/console', () => ({ PageHeader: () => <header data-testid="entete" /> }));

import DashboardPage from '../page';

beforeEach(() => {
  ETAT.user = { id: 3, roles: ['agent'], agency_id: 7, first_name: 'Sokhna' };
  ETAT.role = 'agent';
});

/** TCK-4105 — chaque bloc se charge avec son profil : le rendu attend les modules. */
async function monter() {
  const page = await DashboardPage();
  let rendu!: ReturnType<typeof render>;
  await act(async () => {
    rendu = render(page);
  });
  await act(async () => {
    await vi.dynamicImportSettled();
  });
  return rendu;
}

describe('accueil — la journée de l’agent', () => {
  it('l’agent : « Ma journée », ses chiffres passés, les brouillons en tête ; ni salut ni tuiles', async () => {
    await monter();
    const journee = screen.getByTestId('ma-journee');
    expect(journee).toHaveAttribute('data-biens', '25');
    expect(journee.firstElementChild).toBe(screen.getByTestId('brouillons'));
    expect(screen.queryByTestId('tuiles')).toBeNull();
    expect(screen.queryByTestId('entete')).toBeNull();
  });

  it('P376.02 — l’agent qui loue un logement voit son loyer et son entrée dans les lieux ; un autre agent, non', async () => {
    const { unmount } = await monter();
    expect(screen.queryByTestId('loyer')).toBeNull();
    unmount();
    ETAT.user = { id: 3, roles: ['agent', 'customer', 'tenant'], agency_id: 7, first_name: 'Sokhna' };
    await monter();
    expect(screen.getByTestId('ma-journee')).toContainElement(screen.getByTestId('loyer'));
    expect(screen.getByTestId('check-list')).toBeInTheDocument();
  });

  it('un admin d’agence qui est aussi agent, sur son profil d’admin : son accueil, pas la journée', async () => {
    ETAT.user = { id: 1, roles: ['agency_admin', 'agent'], agency_id: 7, first_name: 'Awa' };
    ETAT.role = 'agency_admin';
    await monter();
    expect(screen.queryByTestId('ma-journee')).toBeNull();
    expect(screen.getByTestId('tuiles')).toBeInTheDocument();
  });
});
