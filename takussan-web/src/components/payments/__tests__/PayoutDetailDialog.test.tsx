import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { PayoutDetailDialog } from '../PayoutDetailDialog';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);

const api = doublerLApi();

const SANS_GESTE = { approve: false, pay: false, cancel: false, mark_failed: false };

/** Un reversement de 20 000 à 10 %, que la reprise ramène à zéro ; un moyen et une destination étaient prévus. */
const NET_NUL = {
  id: 7, reference_number: 'PO-7', landlord_id: 42, issued_by_id: 9, approved_by_id: null, agency_id: 3, status: 'pending',
  gross_amount: 20000, commission_amount: 2000, fees_amount: null, clawback_amount: 18000, net_amount: 0, currency: 'XOF',
  payment_method: 'wave', payee_role: 'landlord', payout_method_id: 8, payout_method_masked: '•••• 4567',
  period_start: '2026-09-01', period_end: '2026-09-30', created_at: '2026-10-01T00:00:00Z', abilities: SANS_GESTE,
};

async function ouvrir(reversement: object) {
  api.sur('GET', '/api/payouts/7', { data: { ...NET_NUL, ...reversement } });
  rendre(<PayoutDetailDialog payoutId={7} onClose={() => {}} />);
  await screen.findByText('Brut');
}

// P346.02 (TCK-4008 ; ADR-0039, amendement du 2026-10-24, point 2.6)
describe('PayoutDetailDialog — un reversement à net nul', () => {
  it('se marque effectué sans rien demander, et dit la reprise qui le compense', async () => {
    await ouvrir({ abilities: { ...SANS_GESTE, pay: true } });

    expect(screen.getByText(/^Compensé par une reprise de 18.000/)).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByText('Destination prévue')).not.toBeInTheDocument();

    api.sur('POST', '/api/payouts/7/mark-processed', { data: { ...NET_NUL, status: 'completed' } });
    await userEvent.click(screen.getByRole('button', { name: 'Marquer effectué' }));
    await api.auRepos();
    expect(api.appels('/api/payouts/7/mark-processed').map((a) => a.corps)).toEqual([{}]);
    // Aucune destination ne se lit : il n'y en a pas à choisir.
    expect(api.appels('/api/payout-methods')).toEqual([]);
  });

  it('s’approuve sans destination, et sans annoncer qu’il se paiera en espèces', async () => {
    await ouvrir({ status: 'awaiting_approval', payout_method_masked: null, abilities: { ...SANS_GESTE, approve: true } });

    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.queryByText(/ne se paiera qu'en espèces/)).not.toBeInTheDocument();
    api.sur('POST', '/api/payouts/7/approve', { data: { ...NET_NUL } });
    await userEvent.click(screen.getByRole('button', { name: 'Approuver' }));
    await api.auRepos();
    expect(api.appels('/api/payouts/7/approve')).toHaveLength(1);
    expect(api.appels('/api/payout-methods')).toEqual([]);
  });

  it('sans reprise, il ne parle pas de reprise', async () => {
    await ouvrir({ clawback_amount: null });

    expect(screen.getByText('Net à zéro : aucun argent n\'est à verser.')).toBeInTheDocument();
    expect(screen.queryByText(/Compensé par une reprise/)).not.toBeInTheDocument();
  });

  it('témoin : un net positif demande toujours son moyen et sa référence', async () => {
    api.sur('GET', '/api/payout-methods', { data: [] });
    await ouvrir({ clawback_amount: 8000, net_amount: 10000, abilities: { ...SANS_GESTE, pay: true } });

    expect(screen.getByRole('textbox', { name: 'Référence de la transaction' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Marquer effectué' })).toBeDisabled();
    expect(screen.queryByText(/aucun argent/)).not.toBeInTheDocument();
  });
});
