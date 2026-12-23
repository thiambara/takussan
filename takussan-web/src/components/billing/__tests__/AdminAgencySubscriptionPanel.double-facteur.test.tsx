/**
 * TCK-3070, TCK-3084 — les trois gestes d'abonnement d'une agence disent leur effet AVANT d'agir, puis passent sous
 * step-up (`ProtectedActions::STEP_UP`) : un premier refus `two_factor_step_up_required` ouvre la boîte de code, puis
 * le geste est rejoué une fois et réussit.
 *
 *  · « Changer de plan… » : le plan visé, puis ce qui change, lu dans `…/subscription/preview` — rien ne part avant
 *    « Passer en Standard » (AC4) ;
 *  · « Clore l'abonnement… » : motif d'au moins 5 caractères ET phrase « CLORE », `reason` dans le corps, et aucune
 *    phrase d'effet que le code ne tient pas (AC5 ; absorbe `cloture-motivee.tck-3080`) ;
 *  · « Modifier les dérogations… » : sur place, sans clore (TCK-2222).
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
const PRO = {
  id: 2, code: 'pro', label: 'Pro', description: null, monthly_price_xof: 25000, platform_fee_pct: 3, trial_days: 0,
  limits: { max_active_listings: 100 }, is_active: true, sort_order: 2, created_at: null, updated_at: null,
};
const STANDARD = { ...PRO, id: 4, code: 'standard', label: 'Standard', monthly_price_xof: 10000, platform_fee_pct: 5, limits: { max_active_listings: 40 }, sort_order: 1 };
const ABONNEMENT: AgencySubscription = {
  id: 11,
  agency_id: 3,
  plan_id: 2,
  status: 'active',
  trial_ends_at: null,
  current_period_start: '2026-11-14T10:00:00+00:00',
  current_period_end: '2026-12-14T10:00:00+00:00',
  ended_at: null,
  platform_fee_pct_override: null,
  limits_override: { max_agents: 20 },
  effective_platform_fee_pct: 3,
  effective_limits: { max_agents: 20, max_active_listings: 100, max_branches: 2 },
  plan: PRO,
  created_at: null,
  updated_at: null,
};
const APERCU = {
  from: { plan: { id: 2, code: 'pro', label: 'Pro' }, monthly_amount: '25000', fee_pct: '3.00', limits: { max_active_listings: 100 } },
  to: { plan: { id: 4, code: 'standard', label: 'Standard' }, monthly_amount: '10000', fee_pct: '5.00', limits: { max_active_listings: 40 } },
  over_quota: { properties: 12, agents: 0 },
};

function refuseUneFoisPuisSert(methode: 'POST' | 'PATCH', chemin: string) {
  let n = 0;
  api
    .sur('GET', BASE, { data: ABONNEMENT })
    .sur('GET', '/api/admin/plans', { data: [STANDARD, PRO] })
    .sur('GET', `${BASE}/preview`, { data: APERCU })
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
        <AdminAgencySubscriptionPanel agencyId={3} agencyName="Dakar Immo" />
      </GardeDoubleFacteur>
    </ToastProvider>,
    { gestes: SUPER_ADMIN },
  );
}

describe('AC4 — « Changer de plan… » dit son effet avant tout POST, puis passe sous step-up', () => {
  it('Pro → Standard : commission, quota, dépassement ; un POST au verbe, rejoué une fois après la preuve', async () => {
    refuseUneFoisPuisSert('POST', BASE);
    const user = userEvent.setup();
    monter();

    await user.click(await screen.findByRole('button', { name: 'Changer de plan…' }));
    const dialogue = await screen.findByTestId('recapitulatif-du-geste');
    expect(within(dialogue).getByText(/^Aujourd’hui : Pro · 25\s000\sF\sCFA par mois · commission 3\s%$/)).toBeInTheDocument();
    // Le plan en cours ne se choisit pas ; rien n'est lu ni envoyé avant un choix.
    expect(within(dialogue).getByRole('radio', { name: 'Pro (actuel)' })).toHaveAttribute('aria-disabled', 'true');
    expect(within(dialogue).getByTestId('recapitulatif-confirmer')).toBeDisabled();

    await user.click(within(dialogue).getByRole('radio', { name: 'Standard' }));
    const verbe = await within(dialogue).findByRole('button', { name: 'Passer en Standard' });
    await waitFor(() => expect(verbe).toBeEnabled());
    expect(dialogue).toHaveTextContent(/Commission.*3\s%.*5\s%/);
    expect(dialogue).toHaveTextContent(/Quota.*100 biens.*40 biens/);
    expect(dialogue).toHaveTextContent('12 biens publiés dépassent le quota du plan Standard.');
    expect(api.appels(`${BASE}/preview`)[0].requete.get('plan_id')).toBe('4');
    expect(api.appels(BASE).filter((a) => a.methode === 'POST')).toHaveLength(0);

    await user.click(verbe);
    await prouver(user);
    await waitFor(() => expect(api.appels(BASE).filter((a) => a.methode === 'POST')).toHaveLength(2));
    expect(api.appels(BASE).filter((a) => a.methode === 'POST')[1].corps).toEqual({ plan_id: 4 });
    expect(api.appels(STEP_UP)).toHaveLength(1);
  });
});

describe('AC5 — « Clore l’abonnement… » : motif, phrase, récapitulatif, puis step-up', () => {
  it('inactif sans « CLORE » ni motif de 5 caractères ; `reason` part ; ni « brouillon » ni « repassent »', async () => {
    const CLOTURE = `${BASE}/cancel`;
    refuseUneFoisPuisSert('POST', CLOTURE);
    const user = userEvent.setup();
    monter();

    await user.click(await screen.findByRole('button', { name: 'Clore l’abonnement…' }));
    const dialogue = await screen.findByRole('dialog');
    expect(within(dialogue).getByTestId('recapitulatif-cloture')).toHaveTextContent('Le plan Pro s’arrête aujourd’hui ; aucun renouvellement le 14 déc.');
    expect(dialogue).toHaveTextContent('Les baux en cours, les loyers et les reversements continuent.');
    expect(dialogue.textContent).not.toMatch(/brouillon|repassent/);

    const envoyer = screen.getByTestId('confirm-action-submit');
    await user.click(envoyer);
    await user.type(screen.getByTestId('confirm-action-input'), 'CLORE');
    expect(envoyer).toBeDisabled();
    await user.type(screen.getByTestId('confirm-action-reason'), 'Fin');
    expect(envoyer).toBeDisabled();
    await user.type(screen.getByTestId('confirm-action-reason'), ' de contrat.');
    expect(api.appels(CLOTURE)).toHaveLength(0);
    await user.click(envoyer);
    await prouver(user);

    await waitFor(() => expect(api.appels(CLOTURE)).toHaveLength(2));
    expect(api.appels(CLOTURE)[1].corps).toEqual({ reason: 'Fin de contrat.' });
    expect(api.appels(STEP_UP)).toHaveLength(1);
  });
});

describe('« Modifier les dérogations… » — sous step-up, sans clore', () => {
  it('refus step-up, boîte de code, puis rejeu réussi ; ni clôture ni nouveau plan', async () => {
    const DEROGATIONS = `${BASE}/overrides`;
    refuseUneFoisPuisSert('PATCH', DEROGATIONS);
    const user = userEvent.setup();
    monter();

    await user.click(await screen.findByRole('button', { name: 'Modifier les dérogations…' }));
    const carte = await screen.findByRole('region', { name: 'Modifier les dérogations' });
    await user.click(within(carte).getByRole('button', { name: 'Enregistrer les dérogations' }));
    await prouver(user);

    await waitFor(() => expect(api.appels(DEROGATIONS)).toHaveLength(2));
    expect(api.appels(STEP_UP)).toHaveLength(1);
    expect(api.appels(`${BASE}/cancel`)).toHaveLength(0);
    expect(api.appels(BASE).filter((a) => a.methode === 'POST')).toHaveLength(0);
  });
});

describe('consultation seule', () => {
  it('viewer : le résumé et la phrase, sans `admin/plans` ni aucun geste', async () => {
    api.sur('GET', BASE, { data: ABONNEMENT });
    rendre(<AdminAgencySubscriptionPanel agencyId={3} />, {
      gestes: { level: 'viewer', abilities: ['platform.console.access', 'platform.agencies.view'] },
    });
    expect(await screen.findByText('Consultation seule : les changements d’abonnement reviennent aux super-administrateurs.')).toBeInTheDocument();
    await api.auRepos();
    expect(api.appels('/api/admin/plans')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: /dérogations|Changer de plan|Clore/ })).toBeNull();
  });
});
