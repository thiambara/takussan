import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { cancelAdminAgencySubscription, fetchAdminAgencySubscription, fetchAdminPlans } from '@/lib/queries/super-admin';
import { avecGestes } from '@/test/habilitations';
import { withIntl } from '@/test/intl';
import type { AgencySubscription } from '@/types/super-admin';

import { AdminAgencySubscriptionPanel } from '../AdminAgencySubscriptionPanel';

vi.mock('@/lib/queries/super-admin', () => ({
  fetchAdminAgencySubscription: vi.fn(),
  fetchAdminPlans: vi.fn(),
  assignAdminAgencySubscription: vi.fn(),
  cancelAdminAgencySubscription: vi.fn(),
  updateAdminAgencySubscriptionOverrides: vi.fn(),
}));

vi.mock('@/components/ui/toast', () => ({ useToast: () => ({ add: vi.fn() }) }));

const abonnement = {
  id: 11,
  agency_id: 3,
  plan_id: 2,
  status: 'active',
  trial_ends_at: null,
  current_period_start: '2026-10-21T10:00:00+00:00',
  current_period_end: '2026-11-20T10:00:00+00:00',
  ended_at: null,
  platform_fee_pct_override: null,
  limits_override: {},
  effective_platform_fee_pct: 5,
  effective_limits: { max_agents: 5, max_active_listings: 50, max_branches: 1 },
  plan: undefined,
  created_at: null,
  updated_at: null,
} as AgencySubscription;

/**
 * TCK-3080 — `POST …/subscription/cancel` exige un `reason` (5 à 500 caractères) : « Clôturer » ouvre une
 * confirmation avec un champ motif, et rien ne part avant qu'il soit rempli.
 */
describe('AdminAgencySubscriptionPanel — clôture motivée (TCK-3080)', () => {
  beforeEach(() => {
    vi.mocked(fetchAdminAgencySubscription).mockResolvedValue({ data: abonnement });
    vi.mocked(fetchAdminPlans).mockResolvedValue({ data: [] } as never);
    vi.mocked(cancelAdminAgencySubscription).mockReset().mockResolvedValue({ data: null });
  });

  it('« Clôturer » ouvre la confirmation ; le motif part en `reason`', async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(withIntl(
      <QueryClientProvider client={queryClient}>
        {/* TCK-3082 — écrire l'abonnement est un geste du seul super_admin. */}
      {avecGestes(<AdminAgencySubscriptionPanel agencyId={3} />)}
      </QueryClientProvider>,
    ));
    const u = userEvent.setup();

    await u.click(await screen.findByRole('button', { name: 'Clôturer' }));
    expect(cancelAdminAgencySubscription).not.toHaveBeenCalled();

    await u.type(screen.getByTestId('confirm-action-input'), 'CLORE');
    expect(screen.getByTestId('confirm-action-submit')).toBeDisabled();
    await u.type(screen.getByTestId('confirm-action-reason'), 'Agence fermée à sa demande.');
    await u.click(screen.getByTestId('confirm-action-submit'));

    await waitFor(() => expect(cancelAdminAgencySubscription).toHaveBeenCalledWith(3, 'Agence fermée à sa demande.'));
  });
});
