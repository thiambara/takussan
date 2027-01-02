import { act, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { rendre } from '@/test/rendu';

/**
 * P305.03 (TCK-3591) — le prestataire invité qui a quitté l'assistant retrouve, en tête de son accueil, l'intervention
 * que l'agence a jointe à l'invitation. L'API dit seule si elle attend encore (lien non consommé, encore à prendre).
 */
const etat = vi.hoisted(() => ({
  roles: ['service_provider'] as string[],
  profilActif: 'service_provider:31' as string | undefined,
  intervention: null as Record<string, unknown> | null,
  panne: false,
  appels: [] as string[],
}));

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('next-intl/server', async () => (await import('@/test/intl')).mockTraductionsServeur());
vi.mock('@/app/actions/auth', () => ({ getMeAction: async () => ({ id: 3, roles: etat.roles, agency_id: null, first_name: 'Demba' }) }));
vi.mock('@/app/actions/profiles', () => ({
  getMyProfilesAction: async () => ({
    ok: true,
    data: { data: [{ id: 'service_provider:31', type: 'service_provider', numeric_id: 31, agency_id: null, status: 'active' }] },
  }),
}));
vi.mock('@/lib/queries/dashboard-me', () => ({
  fetchDashboardMe: async () => null,
  aDesChiffres: () => false,
}));
vi.mock('@/lib/session', () => ({ getActiveProfileId: async () => etat.profilActif, getToken: async () => 'jeton' }));
vi.mock('@/lib/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api')>()),
  apiRequest: async (chemin: string) => {
    etat.appels.push(chemin);
    if (etat.panne) throw new Error('hors ligne');
    return { data: chemin.includes('intervention-d-origine') ? etat.intervention : [] };
  },
}));
vi.mock('@/components/wizard/WizardDraftsBanner', () => ({ WizardDraftsBanner: () => null }));
vi.mock('@/components/accueil/prestataire/AccueilDuPrestataire', () => ({
  AChiffrer: () => null,
  JourneeDuPrestataire: () => null,
  ResumeDuPrestataire: () => null,
}));

import DashboardPage from '../page';

const dans = (heures: number) => new Date(Date.now() + heures * 3_600_000).toISOString();

beforeEach(() => {
  etat.roles = ['service_provider'];
  etat.profilActif = 'service_provider:31';
  etat.intervention = { id: 501, title: 'Fuite sous évier', agency: { name: 'Dakar Immo' }, respond_by: dans(20) };
  etat.panne = false;
  etat.appels = [];
});

/** TCK-4105 — chaque bloc se charge avec son profil : le rendu attend les modules. */
async function monter() {
  const page = await DashboardPage();
  let rendu!: ReturnType<typeof rendre>;
  await act(async () => {
    rendu = rendre(page);
  });
  await act(async () => {
    await vi.dynamicImportSettled();
  });
  return rendu;
}

describe('accueil du prestataire — l’intervention de l’invitation', () => {
  it('assistant quitté : son titre, l’agence, l’échéance, et « Voir l’intervention » mène à l’assistant du profil', async () => {
    await monter();
    const rappel = screen.getByRole('region', { name: 'Une intervention vous attend' });
    expect(rappel).toHaveTextContent('Fuite sous évier');
    expect(rappel).toHaveTextContent('Dakar Immo');
    expect(rappel).toHaveTextContent('À traiter sous 20 h');
    expect(screen.getByRole('link', { name: 'Voir l’intervention' })).toHaveAttribute('href', '/onboarding/service-provider?sp=31');
    expect(etat.appels).toEqual(['/api/me/profiles/31/intervention-d-origine?fields[intervention_d_origine]=title,agency,respond_by']);
  });

  it('sans échéance annoncée ni titre : le rappel reste, sans délai', async () => {
    etat.intervention = { id: 501, title: null, agency: null, respond_by: null };
    await monter();
    const rappel = screen.getByRole('region', { name: 'Une intervention vous attend' });
    expect(rappel).not.toHaveTextContent(/À traiter|dépassé/);
    expect(screen.getByRole('link', { name: 'Voir l’intervention' })).toBeInTheDocument();
  });

  it('lien consommé, intervention prise, ou lecture en panne : aucun rappel, et l’accueil s’ouvre', async () => {
    etat.intervention = null;
    const { unmount } = await monter();
    expect(screen.queryByRole('region', { name: 'Une intervention vous attend' })).toBeNull();
    unmount();

    etat.panne = true;
    await monter();
    expect(screen.queryByRole('region', { name: 'Une intervention vous attend' })).toBeNull();
  });

  it('sans cookie de profil : le profil prestataire du compte ; un autre persona n’interroge rien', async () => {
    etat.profilActif = undefined;
    const { unmount } = await monter();
    expect(screen.getByRole('link', { name: 'Voir l’intervention' })).toBeInTheDocument();
    unmount();

    etat.appels = [];
    etat.roles = ['customer'];
    await monter();
    expect(etat.appels.filter((c) => c.includes('intervention-d-origine'))).toEqual([]);
  });
});
