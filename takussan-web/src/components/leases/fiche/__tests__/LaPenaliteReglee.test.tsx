/** P349.04 (TCK-4025) — la pénalité se marque réglée par une feuille, et ce règlement s'annule seul. */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ToastProvider } from '@/components/ui/toast';
import fr from '@/messages/fr.json';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import type { LeasePayment } from '@/types/lease';
import { LeaseSchedule } from '../../LeaseSchedule';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);

const api = doublerLApi();
const MARQUER = '/api/lease-payments/12/late-fee/mark-paid';
const ANNULER = '/api/lease-payments/12/late-fee/annul';
const t = fr.lease.schedule.lateFee;

const LIGNE: LeasePayment = {
  id: 12,
  lease_id: 1,
  payer_id: 4,
  collector_id: null,
  reference_number: 'LP-2026-0012',
  amount: 150000,
  currency: 'XOF',
  payment_method: null,
  payment_type: 'rent',
  period_start: '2026-04-01',
  period_end: '2026-04-30',
  due_date: '2026-04-05',
  paid_at: null,
  status: 'late',
  paid_amount: 0,
  remaining_amount: 150000,
  late_fee_amount: 7500,
  late_fee_applied_at: '2026-04-15T00:00:00+00:00',
  late_fee_paid_at: null,
  late_fee_outstanding: 7500,
  late_fee_payable_online: false,
  amount_due: 150000,
  receipt_available: false,
  is_overdue: true,
  notes: null,
  created_at: '2026-04-01T00:00:00+00:00',
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-05-20T10:00:00Z') });
});
afterEach(() => {
  vi.useRealTimers();
});

async function ouvrir(user: ReturnType<typeof userEvent.setup>, ligne: LeasePayment, geste: string) {
  api.parDefaut({ data: [] });
  api.sur('GET', '/api/leases/1/payments', { data: [ligne], meta: { total: 1, per_page: 100, current_page: 1, last_page: 1 } });
  rendre(
    <ToastProvider>
      <LeaseSchedule leaseId={1} canManage canRecordPayment />
    </ToastProvider>,
  );
  await user.click(await screen.findByRole('button', { name: /Autres gestes pour/ }));
  await user.click(await screen.findByRole('menuitem', { name: geste }));
  return screen.findByRole('dialog');
}

// Par libellé dans le calendrier : une recherche par rôle y calcule l'accessibilité de chaque jour (20 s dépassées sous charge).
describe('la pénalité réglée', () => {
  it('ouvrir n’enregistre rien : le montant, le moyen et la date se lisent d’abord, puis partent', async () => {
    const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 });
    api.sur('POST', MARQUER, { data: LIGNE });
    const feuille = await ouvrir(user, LIGNE, fr.lease.fiche.echeancier.marquerPenalite);
    expect(feuille).toHaveTextContent(/7.500/);
    expect(api.appels(MARQUER)).toHaveLength(0);

    await user.click(within(feuille).getByLabelText(/^Moyen de paiement/));
    await user.click(await screen.findByRole('option', { name: fr.payments.methods.bank_transfer }));
    const date = within(feuille).getByLabelText(/^Date du paiement/);
    expect(date).toHaveTextContent('20 mai 2026');
    await user.click(date);
    expect(await screen.findByLabelText(/21 mai 2026/)).toBeDisabled();
    await user.click(screen.getByLabelText(/\b4 mai 2026/));
    await user.click(within(feuille).getByText(t.enregistrer));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.appels(MARQUER).map((a) => a.corps)).toEqual([{ payment_method: 'bank_transfer', paid_at: '2026-05-04' }]);
  });

  it('un refus se lit dans la feuille, qui reste ouverte', async () => {
    const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 });
    api.refuser('POST', MARQUER, 409, { code: 'lease_payment.late_fee_not_due', message: 'Cette pénalité est déjà réglée.' });
    const feuille = await ouvrir(user, LIGNE, fr.lease.fiche.echeancier.marquerPenalite);
    await user.click(within(feuille).getByRole('button', { name: t.enregistrer }));
    expect(await within(feuille).findByRole('alert')).toHaveTextContent('Cette pénalité est déjà réglée.');
  });

  it('s’annule seule, motif à l’appui, sur le droit que l’API rend', async () => {
    const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 });
    api.sur('POST', ANNULER, { data: LIGNE });
    const reglee: LeasePayment = {
      ...LIGNE,
      late_fee_paid_at: '2026-05-04T00:00:00+00:00',
      late_fee_outstanding: 0,
      abilities: { pay: false, remind: false, record_payment: true, annul_late_fee: true },
    };
    const dialogue = await ouvrir(user, reglee, t.annulation.action);
    expect(dialogue).toHaveTextContent(/Le loyer ne change pas/);
    await user.type(within(dialogue).getByLabelText(/Motif/), 'Mauvaise ligne');
    await user.click(within(dialogue).getByRole('button', { name: t.annulation.action }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.appels(ANNULER)[0]!.corps).toEqual({ reason: 'Mauvaise ligne' });
  });
});
