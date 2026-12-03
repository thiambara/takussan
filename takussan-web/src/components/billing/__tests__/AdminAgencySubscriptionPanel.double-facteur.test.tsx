/**
 * TCK-3070 (relevé de TCK-3045) — assigner un plan, clore l'abonnement et modifier les dérogations d'une agence passent
 * sous step-up (`ProtectedActions::STEP_UP`) : un premier refus `two_factor_step_up_required` ouvre la boîte de code,
 * puis le geste est rejoué et réussit. Le récapitulatif de l'effet viendra avec TCK-3084.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { GardeDoubleFacteur } from '@/components/auth/GardeDoubleFacteur';
import { ToastProvider } from '@/components/ui/toast';
import { ApiError } from '@/lib/api';
import { doublerLApi } from '@/test/api-simulee';
import { SUPER_ADMIN } from '@/test/habilitations';
import { rendre } from '@/test/rendu';
import type { AgencySubscription } from '@/types/super-admin';

import { AdminAgencySubscriptionPanel } from '../AdminAgencySubscriptionPanel';

vi.mock('@/app/actions/security', () => ({ twoFactorEnableAction: vi.fn(), twoFactorConfirmAction: vi.fn() }));

const api = doublerLApi();

const BASE = '/api/admin/agencies/3/subscription';
const STEP_UP = '/api/auth/two-factor/step-up';
const ABONNEMENT: AgencySubscription = {
  id: 11,
  agency_id: 3,
  plan_id: 2,
  status: 'active',
  trial_ends_at: null,
  current_period_start: '2026-11-21T10:00:00+00:00',
  current_period_end: '2026-12-21T10:00:00+00:00',
  ended_at: null,
  platform_fee_pct_override: 1,
  limits_override: { max_agents: 20 },
  effective_platform_fee_pct: 1,
  effective_limits: { max_agents: 20, max_active_listings: 50, max_branches: 2 },
  plan: undefined,
  created_at: null,
  updated_at: null,
};
const PLAN = {
  id: 4,
  code: 'standard',
  label: 'Standard',
  description: null,
  monthly_price_xof: 15000,
  platform_fee_pct: 5,
  trial_days: 0,
  limits: { max_agents: 5 },
  is_active: true,
  sort_order: 1,
  created_at: null,
  updated_at: null,
};

function refuseUneFoisPuisSert(methode: 'POST' | 'PATCH', chemin: string) {
  let n = 0;
  api
    .sur('GET', BASE, { data: ABONNEMENT })
    .sur('GET', '/api/admin/plans', { data: [PLAN] })
    .sur(methode, chemin, () => {
      n += 1;
      if (n === 1) throw new ApiError(403, { code: 'two_factor_step_up_required', message: 'Second facteur requis.' });
      return { data: ABONNEMENT };
    })
    .sur('POST', STEP_UP, { data: { valid_until: '2026-12-03T10:10:00Z' } });
}

async function prouver(user: ReturnType<typeof userEvent.setup>) {
  await user.type(await screen.findByLabelText('Code à 6 chiffres'), '123456');
  await user.click(screen.getByRole('button', { name: 'Confirmer' }));
}

function monter() {
  rendre(
    <ToastProvider>
      <GardeDoubleFacteur>
        <AdminAgencySubscriptionPanel agencyId={3} />
      </GardeDoubleFacteur>
    </ToastProvider>,
    { gestes: SUPER_ADMIN },
  );
}

describe('<AdminAgencySubscriptionPanel> — sous step-up (TCK-3070)', () => {
  it('« Enregistrer les dérogations » : refus step-up, boîte de code, puis rejeu réussi', async () => {
    const DEROGATIONS = `${BASE}/overrides`;
    refuseUneFoisPuisSert('PATCH', DEROGATIONS);
    const user = userEvent.setup();
    monter();

    const carte = await screen.findByRole('region', { name: 'Modifier les dérogations' });
    await user.click(within(carte).getByRole('button', { name: 'Enregistrer les dérogations' }));
    await prouver(user);

    await waitFor(() => expect(api.appels(DEROGATIONS)).toHaveLength(2));
    expect(api.appels(STEP_UP)).toHaveLength(1);
  });

  it('« Clôturer » : refus step-up, boîte de code, puis rejeu réussi', async () => {
    const CLOTURE = `${BASE}/cancel`;
    refuseUneFoisPuisSert('POST', CLOTURE);
    const user = userEvent.setup();
    monter();

    await user.click(await screen.findByRole('button', { name: 'Clôturer' }));
    await user.type(screen.getByTestId('confirm-action-input'), 'CLORE');
    await user.type(screen.getByTestId('confirm-action-reason'), 'Agence fermée à sa demande.');
    await user.click(screen.getByTestId('confirm-action-submit'));
    await prouver(user);

    await waitFor(() => expect(api.appels(CLOTURE)).toHaveLength(2));
    expect(api.appels(STEP_UP)).toHaveLength(1);
  });

  it('« Assigner » : refus step-up, boîte de code, puis rejeu réussi', async () => {
    refuseUneFoisPuisSert('POST', BASE);
    const user = userEvent.setup();
    monter();

    await user.click(await screen.findByRole('combobox'));
    await user.click(await screen.findByRole('option', { name: 'Standard' }));
    await user.click(screen.getByRole('button', { name: 'Assigner' }));
    await prouver(user);

    await waitFor(() => expect(api.appels(BASE).filter((a) => a.methode === 'POST')).toHaveLength(2));
    expect(api.appels(STEP_UP)).toHaveLength(1);
  });
});
