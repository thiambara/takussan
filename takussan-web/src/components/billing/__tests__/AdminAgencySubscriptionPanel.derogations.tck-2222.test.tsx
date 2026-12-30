import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  assignAdminAgencySubscription,
  fetchAdminAgencySubscription,
  fetchAdminPlans,
  updateAdminAgencySubscriptionOverrides,
} from '@/lib/queries/super-admin';
import { avecGestes } from '@/test/habilitations';
import { withIntl } from '@/test/intl';
import type { AgencySubscription } from '@/types/super-admin';

import { AdminAgencySubscriptionPanel } from '../AdminAgencySubscriptionPanel';
import { SubscriptionSummary } from '../SubscriptionSummary';

vi.mock('@/lib/queries/super-admin', () => ({
  fetchAdminAgencySubscription: vi.fn(),
  fetchAdminPlans: vi.fn(),
  assignAdminAgencySubscription: vi.fn(),
  cancelAdminAgencySubscription: vi.fn(),
  updateAdminAgencySubscriptionOverrides: vi.fn(),
  fetchAdminAgencySubscriptionPreview: vi.fn(), // TCK-3084
}));

const toastAdd = vi.fn();
vi.mock('@/components/ui/toast', () => ({ useToast: () => ({ add: toastAdd }) }));

const abonnement: AgencySubscription = {
  id: 11,
  agency_id: 3,
  plan_id: 2,
  status: 'trialing',
  trial_ends_at: '2026-11-03T10:00:00+00:00',
  current_period_start: '2026-10-21T10:00:00+00:00',
  current_period_end: '2026-11-20T10:00:00+00:00',
  ended_at: null,
  platform_fee_pct_override: 1,
  limits_override: { max_agents: 20 },
  effective_platform_fee_pct: 1,
  effective_limits: { max_agents: 20, max_active_listings: 50, max_branches: 2 },
  plan: undefined,
  created_at: null,
  updated_at: null,
};

function rendre() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(withIntl(
    <QueryClientProvider client={queryClient}>
      {/* TCK-3082 — écrire l'abonnement est un geste du seul super_admin. */}
      {avecGestes(<AdminAgencySubscriptionPanel agencyId={3} />)}
    </QueryClientProvider>,
  ));
  return queryClient;
}

/**
 * TCK-2222 (P214.01, décision du porteur du 2026-10-24) — « Modifier les dérogations » est un
 * geste séparé de « Changer de plan » : ses champs partent de l'abonnement en cours, et il envoie
 * les quatre dérogations (vide → `null`, la valeur du plan revient) à la route qui modifie sur
 * place, sans clore l'abonnement. Le résumé montre les dérogations actives.
 */
describe('AdminAgencySubscriptionPanel — modifier les dérogations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchAdminAgencySubscription).mockResolvedValue({ data: abonnement });
    vi.mocked(fetchAdminPlans).mockResolvedValue({ data: [] } as unknown as Awaited<ReturnType<typeof fetchAdminPlans>>);
    vi.mocked(updateAdminAgencySubscriptionOverrides).mockResolvedValue({ data: abonnement });
  });

  it('pré-remplit les champs depuis l’abonnement et envoie les quatre dérogations sans réassigner', async () => {
    const user = userEvent.setup();
    rendre();

    // TCK-3084 — le formulaire s'ouvre par « Modifier les dérogations… », toujours sans clore ni changer de plan.
    await user.click(await screen.findByRole('button', { name: 'Modifier les dérogations…' }));
    const carte = await screen.findByRole('region', { name: 'Modifier les dérogations' });
    // ADR-0135 — des champs TEXTE (profils `decimal`, `entier`) : la valeur affichée est une chaîne.
    expect(within(carte).getByLabelText('Commission dérogée (%)')).toHaveValue('1');
    expect(within(carte).getByLabelText('Quota d’agents dérogé')).toHaveValue('20');
    expect(within(carte).getByLabelText('Quota de biens actifs dérogé')).toHaveValue('');

    await user.type(within(carte).getByLabelText('Quota de biens actifs dérogé'), '150');
    await user.type(within(carte).getByLabelText('Commission maximale par paiement dérogée (FCFA)'), '4 000');
    await user.click(within(carte).getByRole('button', { name: 'Enregistrer les dérogations' }));

    await waitFor(() => expect(updateAdminAgencySubscriptionOverrides).toHaveBeenCalledWith(3, {
      platform_fee_pct: 1,
      platform_fee_cap_xof: 4_000,
      limits: { max_active_listings: 150, max_agents: 20, max_branches: null },
    }));
    expect(assignAdminAgencySubscription).not.toHaveBeenCalled();
    await waitFor(() => expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ title: 'Dérogations enregistrées', type: 'success' })));
  });

  it('un champ vidé retire la dérogation', async () => {
    const user = userEvent.setup();
    rendre();

    // TCK-3084 — le formulaire s'ouvre par « Modifier les dérogations… », toujours sans clore ni changer de plan.
    await user.click(await screen.findByRole('button', { name: 'Modifier les dérogations…' }));
    const carte = await screen.findByRole('region', { name: 'Modifier les dérogations' });
    await user.clear(within(carte).getByLabelText('Commission dérogée (%)'));
    await user.click(within(carte).getByRole('button', { name: 'Enregistrer les dérogations' }));

    await waitFor(() => expect(updateAdminAgencySubscriptionOverrides).toHaveBeenCalledWith(3, {
      platform_fee_pct: null,
      platform_fee_cap_xof: null,
      limits: { max_active_listings: null, max_agents: 20, max_branches: null },
    }));
  });

  describe('TCK-3575 (P303.08) — l’abonnement relu pendant la saisie', () => {
    async function saisirPuisRelire(relu: AgencySubscription) {
      const user = userEvent.setup();
      const queryClient = rendre();
      await user.click(await screen.findByRole('button', { name: 'Modifier les dérogations…' }));
      const commission = () => within(screen.getByRole('region', { name: 'Modifier les dérogations' })).getByLabelText('Commission dérogée (%)');
      await screen.findByRole('region', { name: 'Modifier les dérogations' });
      await user.clear(commission());
      await user.type(commission(), '2,5');
      vi.mocked(fetchAdminAgencySubscription).mockResolvedValue({ data: relu });
      await act(() => queryClient.refetchQueries());
      // La relecture est rendue : le résumé, derrière le dialogue, porte le nouveau statut.
      await waitFor(() => expect(screen.getByTestId('resume-de-l-abonnement')).toHaveTextContent('Paiement en retard'));
      return commission();
    }
    const RELU: AgencySubscription = { ...abonnement, status: 'past_due', updated_at: '2026-12-24T03:00:00+00:00' };

    it('état et date changés, dérogations identiques : la saisie reste', async () => {
      expect(await saisirPuisRelire(RELU)).toHaveValue('2,5');
    });

    it.each<[string, Partial<AgencySubscription>, string]>([
      ['commission', { platform_fee_pct_override: 3 }, '3'],
      ['quota', { limits_override: { max_agents: 25 } }, '1'],
    ])('dérogation changée par un autre (%s) : le formulaire repart de la relecture', async (_, change, attendu) => {
      expect(await saisirPuisRelire({ ...RELU, ...change })).toHaveValue(attendu);
    });
  });

  it('sans abonnement ouvert, le geste n’est pas offert', async () => {
    vi.mocked(fetchAdminAgencySubscription).mockResolvedValue({ data: null });
    rendre();

    expect(await screen.findByRole('button', { name: 'Changer de plan…' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Modifier les dérogations…' })).toBeNull();
  });
});

describe('SubscriptionSummary — dérogations actives', () => {
  it('liste les dérogations quand on le lui demande', () => {
    render(withIntl(<SubscriptionSummary subscription={abonnement} showOverrides />));

    const liste = screen.getByRole('list', { name: 'Dérogations actives' });
    expect(within(liste).getByText('Commission plateforme : 1%')).toBeInTheDocument();
    expect(within(liste).getByText('Agents : 20')).toBeInTheDocument();
    expect(within(liste).getAllByRole('listitem')).toHaveLength(2);
  });

  it('TCK-4098 — le plafond dérogé se lit, à côté de la commission', () => {
    const { container } = render(withIntl(
      <SubscriptionSummary subscription={{ ...abonnement, platform_fee_cap_xof_override: 4_000, effective_platform_fee_cap_xof: 4_000 }} showOverrides />,
    ));

    expect(container.textContent).toMatch(/1% · max 4\s000\sF/);
    expect(container.textContent).toMatch(/Commission maximale par paiement : 4\s000\sF\sCFA/);
  });

  it('dit qu’aucune dérogation ne s’applique', () => {
    render(withIntl(
      <SubscriptionSummary subscription={{ ...abonnement, platform_fee_pct_override: null, limits_override: {} }} showOverrides />,
    ));

    expect(screen.getByText('Aucune dérogation : les valeurs du plan s’appliquent.')).toBeInTheDocument();
  });

  it('ne montre rien des dérogations par défaut (écran de facturation de l’agence)', () => {
    render(withIntl(<SubscriptionSummary subscription={abonnement} />));

    expect(screen.queryByText('Dérogations actives')).toBeNull();
  });
});

/**
 * Passe de fidélité du 2026-12-03 (TCK-3084, maquette `console-f09-agence` a, « Abonnement ») — la console lit
 * l'abonnement en deux boîtes : « Abonnement » (six lignes) et « Dérogations ».
 */
describe('AdminAgencySubscriptionPanel — les boîtes « Abonnement » et « Dérogations »', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchAdminPlans).mockResolvedValue({ data: [] } as unknown as Awaited<ReturnType<typeof fetchAdminPlans>>);
  });

  it('un essai : plan et statut, renouvellement à la fin d’essai, dérogations listées', async () => {
    vi.mocked(fetchAdminAgencySubscription).mockResolvedValue({
      data: { ...abonnement, plan: { id: 2, code: 'pro', label: 'Pro', monthly_price_xof: 25000 } as AgencySubscription['plan'], created_at: '2026-10-01T10:00:00+00:00' },
    });
    rendre();

    const resume = await screen.findByTestId('resume-de-l-abonnement');
    expect(within(resume).getByRole('heading', { name: 'Abonnement' })).toBeInTheDocument();
    expect(within(resume).getByText(/^Pro · Période d.essai$/)).toBeInTheDocument();
    expect(within(resume).getByText('50 biens publiés')).toBeInTheDocument();
    expect(within(resume).getByText(/^1\s%\sdes loyers encaissés$/)).toBeInTheDocument();
    expect(within(resume).getByText(/^3 nov\./)).toBeInTheDocument(); // fin d'essai, pas fin de période
    expect(within(resume).getByText(/^1 oct\./)).toBeInTheDocument(); // création de l'abonnement
    const liste = within(resume).getByRole('list', { name: 'Dérogations actives' });
    expect(within(liste).getAllByRole('listitem')).toHaveLength(2);
  });

  it('un abonnement clos : aucun renouvellement', async () => {
    vi.mocked(fetchAdminAgencySubscription).mockResolvedValue({ data: { ...abonnement, status: 'ended', platform_fee_pct_override: null, limits_override: {} } });
    rendre();

    const resume = await screen.findByTestId('resume-de-l-abonnement');
    expect(within(resume).getByText('Renouvellement').nextSibling).toHaveTextContent('—');
    expect(within(resume).getByText('Aucune dérogation : les valeurs du plan s’appliquent.')).toBeInTheDocument();
  });
});
