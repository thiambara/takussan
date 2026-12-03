import { screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '@/components/ui/toast';
import type { PlatformAbilities } from '@/lib/platform-abilities';
import { doublerLApi } from '@/test/api-simulee';
import { SUPER_ADMIN } from '@/test/habilitations';
import { rendre } from '@/test/rendu';
import { AgencyDetailPage } from '../agency-detail';

/**
 * TCK-3082 (ADR-0142 § 2) — la fiche d'agence, tout de suite : un onglet que le niveau ne lit pas n'est pas rendu et
 * sa requête ne part pas (AC1) ; un `?tab=` refusé retombe sur le premier lisible, une équipe en panne n'est pas
 * « Aucun membre rattaché. » (AC2) ; l'abonnement se lit sans `admin/plans` ni bouton d'écriture (AC3).
 */
vi.mock('next/navigation', async () => {
  const navigation = (await import('@/test/navigation-url')).moduleNavigation;
  return { ...navigation, usePathname: () => '/super-admin/agencies/1' };
});

const VIEWER: PlatformAbilities = {
  level: 'viewer',
  abilities: ['platform.console.access', 'platform.reports.view', 'platform.health.view', 'platform.agencies.view'],
};
const SUPPORT: PlatformAbilities = {
  level: 'support',
  abilities: [...VIEWER.abilities, 'platform.users.view', 'platform.users.support', 'platform.users.block', 'platform.moderation.view'],
};

const AGENCE = {
  id: 1,
  name: 'Dakar Immo',
  slug: 'dakar-immo',
  status: 'active',
  is_verified: true,
  verified_at: null,
  primary_admin_id: null,
  license_number: null,
  email: null,
  phone: null,
  logo_url: null,
  properties_count: 0,
  members_count: 21,
  created_at: '2026-01-15T10:00:00+00:00',
  last_activity_at: null,
  website: null,
  description: null,
  commission_rate: null,
  currency: 'XOF',
  founded_at: null,
  public_url: '/agences/dakar-immo',
  primary_admin: null,
  address: null,
  suspension: null,
};

const ABONNEMENT = {
  id: 11,
  agency_id: 1,
  plan_id: 2,
  status: 'active',
  trial_ends_at: null,
  current_period_start: '2026-10-21T10:00:00+00:00',
  current_period_end: '2026-11-20T10:00:00+00:00',
  ended_at: null,
  platform_fee_pct_override: 4,
  limits_override: { max_active_listings: 80 },
  effective_platform_fee_pct: 4,
  effective_limits: { max_agents: 5, max_active_listings: 80, max_branches: 1 },
  plan: { id: 2, code: 'pro', label: 'Pro' },
  created_at: null,
  updated_at: null,
};

const MEMBRE = { id: 5, full_name: 'Awa Ndiaye', email: 'awa@example.test', roles: ['agent'] };

const api = doublerLApi();
api.sur('GET', '/api/admin/agencies/1', { data: AGENCE });
api.sur('GET', '/api/admin/agencies/1/health', {
  data: { active_properties: 3, properties_in_moderation: 0, transactions_30d: 2, revenue_30d: 1000, last_platform_payment_at: null, open_complaints: 0 },
});
api.sur('GET', '/api/admin/agencies/1/properties', { data: [], meta: { total: 0 } });
api.sur('GET', '/api/admin/agencies/1/subscription', { data: ABONNEMENT });
api.sur('GET', '/api/admin/agencies/1/team', { data: [MEMBRE], meta: { total: 1 } });
api.sur('GET', '/api/admin/agencies/1/kyc', { data: null });
api.sur('GET', '/api/admin/plans', { data: [{ id: 2, code: 'pro', label: 'Pro' }] });

const monter = (gestes: PlatformAbilities, url = '') =>
  rendre(
    <ToastProvider>
      <AgencyDetailPage agencyId={1} />
    </ToastProvider>,
    { compte: { utilisateur: { id: 99, roles: [] } }, gestes, url },
  );

const onglets = () => within(screen.getByRole('tablist')).getAllByRole('tab').map((onglet) => onglet.textContent?.trim());

describe('AC1 — viewer : les onglets de son niveau, et zéro appel à `…/kyc` et `…/team`', () => {
  it('Abonnement, Biens, Transactions seulement ; ni KYC ni Équipe ne partent', async () => {
    monter(VIEWER);
    await screen.findByRole('tablist');
    await api.auRepos();
    expect(onglets()).toEqual(['Abonnement', 'Biens', 'Transactions']);
    expect(api.appels('/api/admin/agencies/1/kyc')).toHaveLength(0);
    expect(api.appels('/api/admin/agencies/1/team')).toHaveLength(0);
  });

  it('super_admin : les cinq onglets, KYC par défaut', async () => {
    monter(SUPER_ADMIN);
    await screen.findByRole('tablist');
    await api.auRepos();
    expect(onglets()).toEqual(['KYC', 'Abonnement', 'Équipe', 'Biens', 'Transactions']);
    expect(screen.getByRole('tab', { name: 'KYC' })).toHaveAttribute('aria-selected', 'true');
  });
});

describe('AC2 — un onglet refusé retombe sur le défaut ; une équipe en panne n’est pas une équipe vide', () => {
  it('viewer, `?tab=team` : l’onglet Abonnement est rendu, jamais « Aucun membre rattaché. »', async () => {
    monter(VIEWER, 'tab=team');
    await screen.findByRole('tablist');
    await api.auRepos();
    expect(screen.getByRole('tab', { name: 'Abonnement' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByText('Aucun membre rattaché.')).toBeNull();
    expect(api.appels('/api/admin/agencies/1/team')).toHaveLength(0);
  });

  it('support, `?tab=kyc` : retombe sur Abonnement, sans erreur', async () => {
    monter(SUPPORT, 'tab=kyc');
    await screen.findByRole('tablist');
    await api.auRepos();
    expect(onglets()).toEqual(['Abonnement', 'Équipe', 'Biens', 'Transactions']);
    expect(screen.getByRole('tab', { name: 'Abonnement' })).toHaveAttribute('aria-selected', 'true');
    expect(api.appels('/api/admin/agencies/1/kyc')).toHaveLength(0);
  });

  it('support, équipe en 500 : « momentanément indisponible » et « Réessayer », pas l’état vide', async () => {
    api.refuser('GET', '/api/admin/agencies/1/team', 500, { message: 'Server Error' });
    monter(SUPPORT, 'tab=team');
    expect(await screen.findByTestId('lecture-indisponible')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
    expect(screen.queryByText('Aucun membre rattaché.')).toBeNull();
    expect(screen.queryByText('Server Error')).toBeNull();
  });

  it('support, équipe réussie et vide : « Aucun membre rattaché. »', async () => {
    api.sur('GET', '/api/admin/agencies/1/team', { data: [], meta: { total: 0 } });
    monter(SUPPORT, 'tab=team');
    expect(await screen.findByText('Aucun membre rattaché.')).toBeInTheDocument();
  });

  it('support, équipe réussie : le membre, et « Voir tout » vers la liste des personnes', async () => {
    monter(SUPPORT, 'tab=team');
    expect(await screen.findByText('Awa Ndiaye')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Voir tout' })).toHaveAttribute('href', '/super-admin/users?agency=1');
  });
});

describe('AC3 — l’abonnement en consultation pour qui ne l’écrit pas', () => {
  const ECRITURES = ['Modifier les dérogations', 'Changer de plan', 'Clôturer'];

  it('viewer : le résumé se rend, sans `admin/plans` ni aucun des trois gestes d’écriture', async () => {
    monter(VIEWER);
    expect(await screen.findByText('Pro')).toBeInTheDocument();
    expect(
      screen.getByText('Consultation seule : les changements d’abonnement reviennent aux super-administrateurs.'),
    ).toBeInTheDocument();
    await api.auRepos();
    expect(api.appels('/api/admin/plans')).toHaveLength(0);
    for (const libelle of ECRITURES) {
      expect(screen.queryByText(libelle)).toBeNull();
    }
    expect(screen.queryByRole('button', { name: /Clôturer|Assigner|Enregistrer les dérogations/ })).toBeNull();
  });

  it('super_admin : les trois gestes d’écriture, comme avant', async () => {
    monter(SUPER_ADMIN, 'tab=subscription');
    expect(await screen.findByText('Modifier les dérogations')).toBeInTheDocument();
    expect(screen.getByText('Changer de plan')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Clôturer' })).toBeInTheDocument();
    expect(screen.queryByText('Consultation seule : les changements d’abonnement reviennent aux super-administrateurs.')).toBeNull();
    await api.auRepos();
    expect(api.appels('/api/admin/plans')).toHaveLength(1);
  });
});
