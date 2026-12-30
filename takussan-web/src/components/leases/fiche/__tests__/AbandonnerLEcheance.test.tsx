import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '@/components/ui/toast';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import type { LeasePayment } from '@/types/lease';
import { LeaseSchedule } from '../../LeaseSchedule';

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
  paid_at: null,
  status: 'late',
  paid_amount: 0,
  remaining_amount: 150000,
  late_fee_amount: null,
  late_fee_applied_at: null,
  late_fee_paid_at: null,
  late_fee_outstanding: 0,
  late_fee_payable_online: false,
  amount_due: 150000,
  receipt_available: false,
  is_overdue: true,
  notes: null,
  created_at: '2026-07-01T00:00:00+00:00',
  abilities: { pay: false, remind: false, record_payment: false, write_off: true },
};

/** P345.04 (TCK-3989) — « Abandonner l’échéance », au menu de la ligne, selon le droit que l'API rend. */
describe('LeaseSchedule — abandonner une échéance', () => {
  const api = doublerLApi();

  function monter(echeance: LeasePayment) {
    api.parDefaut({ data: [] });
    api.sur('GET', '/api/leases/1/payments', { data: [echeance], meta: { total: 1, per_page: 100, current_page: 1, last_page: 1 } });
    rendre(
      <ToastProvider>
        <LeaseSchedule leaseId={1} />
      </ToastProvider>,
    );
  }

  async function ouvrirLeDialogue(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByRole('button', { name: /Autres gestes pour/ }));
    await user.click(await screen.findByRole('menuitem', { name: 'Abandonner l’échéance' }));
    return screen.findByRole('dialog');
  }

  it('exige un motif, puis envoie le geste et ferme', async () => {
    const user = userEvent.setup();
    monter(LOYER);
    api.sur('POST', '/api/lease-payments/12/write-off', { data: { ...LOYER, status: 'cancelled' } });

    const dialogue = await ouvrirLeDialogue(user);
    expect(dialogue).toHaveTextContent(/le locataire n’aura plus à payer/);
    const confirmer = within(dialogue).getByRole('button', { name: 'Abandonner l’échéance' });
    expect(confirmer).toBeDisabled();
    await user.type(within(dialogue).getByLabelText(/Motif/), 'Dette irrécouvrable');
    await user.click(confirmer);

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.appels('/api/lease-payments/12/write-off')[0].corps).toEqual({ reason: 'Dette irrécouvrable' });
  });

  it('un refus se lit dans le dialogue, qui reste ouvert', async () => {
    const user = userEvent.setup();
    monter(LOYER);
    api.refuser('POST', '/api/lease-payments/12/write-off', 409, { code: 'payment.checkout_in_progress', message: 'Un paiement en ligne est en cours.' });

    const dialogue = await ouvrirLeDialogue(user);
    await user.type(within(dialogue).getByLabelText(/Motif/), 'Fraude');
    await user.click(within(dialogue).getByRole('button', { name: 'Abandonner l’échéance' }));
    expect(await within(dialogue).findByText('Un paiement en ligne est en cours.')).toBeInTheDocument();
  });

  it('sans le droit, aucun menu', async () => {
    monter({ ...LOYER, abilities: { pay: false, remind: false, record_payment: false, write_off: false } });
    await screen.findByTestId('echeance-12');
    expect(screen.queryByRole('button', { name: /Autres gestes pour/ })).not.toBeInTheDocument();
  });
});
