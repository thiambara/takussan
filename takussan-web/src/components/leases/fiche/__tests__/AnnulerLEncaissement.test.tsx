import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '@/components/ui/toast';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import type { LeasePayment } from '@/types/lease';
import type { LeaseWithRelations } from '@/lib/queries/leases';
import { LeaseSchedule } from '../../LeaseSchedule';
import { CarteCaution } from '../CartesDuBail';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);

const LOYER: LeasePayment = {
  id: 12,
  lease_id: 1,
  payer_id: 4,
  collector_id: null,
  reference_number: 'LP-2026-0012',
  amount: 150000,
  currency: 'XOF',
  payment_method: null,
  payment_type: 'rent',
  period_start: '2026-08-01',
  period_end: '2026-08-31',
  due_date: '2026-08-05',
  paid_at: '2026-08-04T10:00:00+00:00',
  status: 'paid',
  paid_amount: 150000,
  remaining_amount: 0,
  late_fee_amount: null,
  late_fee_applied_at: null,
  late_fee_paid_at: null,
  late_fee_outstanding: 0,
  late_fee_payable_online: false,
  amount_due: 0,
  receipt_available: true,
  is_overdue: false,
  notes: null,
  created_at: '2026-07-01T00:00:00+00:00',
  abilities: { pay: false, remind: false, record_payment: false, annul_payment: true },
};

/** P349.01 (TCK-4021) — « Annuler cet encaissement », au menu de la ligne et sur la carte de la caution, selon le droit rendu. */
describe('Annuler un encaissement saisi par erreur', () => {
  const api = doublerLApi();
  const ANNULER = '/api/lease-payments/12/annul';

  function monter(echeance: LeasePayment) {
    api.parDefaut({ data: [] });
    api.sur('GET', '/api/leases/1/payments', { data: [echeance], meta: { total: 1, per_page: 100, current_page: 1, last_page: 1 } });
    rendre(
      <ToastProvider>
        <LeaseSchedule leaseId={1} />
      </ToastProvider>,
    );
  }

  async function ouvrir(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByRole('button', { name: /Autres gestes pour/ }));
    await user.click(await screen.findByRole('menuitem', { name: 'Annuler cet encaissement' }));
    return screen.findByRole('dialog');
  }

  it('dit l’effet, exige un motif, puis envoie et ferme', async () => {
    const user = userEvent.setup();
    monter(LOYER);
    api.sur('POST', ANNULER, { data: { ...LOYER, status: 'pending' } });

    const dialogue = await ouvrir(user);
    expect(dialogue).toHaveTextContent(/l’échéance redevient due/);
    expect(api.appels(ANNULER)).toHaveLength(0);
    const confirmer = within(dialogue).getByRole('button', { name: 'Annuler cet encaissement' });
    expect(confirmer).toBeDisabled();
    await user.type(within(dialogue).getByLabelText(/Motif/), ' Mauvaise date ');
    await user.click(confirmer);

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.appels(ANNULER)[0].corps).toEqual({ reason: 'Mauvaise date' });
  });

  it('un refus dit quoi défaire, dans le dialogue qui reste ouvert', async () => {
    const user = userEvent.setup();
    monter(LOYER);
    api.refuser('POST', ANNULER, 422, { code: 'lease_payment.annul_in_payout', message: 'Annulez d’abord le reversement PO-1.' });
    const dialogue = await ouvrir(user);
    await user.type(within(dialogue).getByLabelText(/Motif/), 'Erreur');
    await user.click(within(dialogue).getByRole('button', { name: 'Annuler cet encaissement' }));
    expect(await within(dialogue).findByText('Annulez d’abord le reversement PO-1.')).toBeInTheDocument();
  });

  it('sans le droit, ni menu ni bouton', async () => {
    monter({ ...LOYER, abilities: { pay: false, remind: false, record_payment: false, annul_payment: false } });
    await screen.findByTestId('echeance-12');
    expect(screen.queryByRole('button', { name: /Autres gestes pour/ })).not.toBeInTheDocument();
  });

  it('la caution, hors de l’échéancier, s’annule depuis sa carte', async () => {
    const user = userEvent.setup();
    api.sur('POST', ANNULER, { data: LOYER });
    const bail = { id: 1, type: 'residential_rent', deposit_amount: 150000, monthly_rent: 150000, currency: 'XOF' } as LeaseWithRelations;
    const caution: LeasePayment = { ...LOYER, payment_type: 'deposit' };
    const carte = (paiement: LeasePayment) => (
      <ToastProvider>
        <CarteCaution lease={bail} paiements={[paiement]} />
      </ToastProvider>
    );
    const { unmount } = rendre(carte({ ...caution, abilities: undefined }));
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    unmount();

    rendre(carte(caution));
    await user.click(screen.getByRole('button', { name: 'Annuler cet encaissement' }));
    const dialogue = await screen.findByRole('dialog');
    await user.type(within(dialogue).getByLabelText(/Motif/), 'Jamais reçue');
    await user.click(within(dialogue).getByRole('button', { name: 'Annuler cet encaissement' }));
    await waitFor(() => expect(api.appels(ANNULER)).toHaveLength(1));
  });
});
