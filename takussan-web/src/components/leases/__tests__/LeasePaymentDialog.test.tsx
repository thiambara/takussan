/**
 * TCK-681 (P13.01) — « Enregistrer un paiement reçu » règle l'échéance choisie par `mark-paid`.
 *
 * Le dialogue postait sur `POST /api/leases/{id}/payments` un montant, une période, `paid_at` et
 * une référence. La création ne lit ni `paid_at` ni la référence : saisir un loyer reçu ajoutait
 * une échéance EN ATTENTE, sans date, à côté de celle qui restait due. La voie gardée
 * (`mark-paid` : verrou, checkout ouvert, caution) n'avait aucun appelant dans le front.
 */
import { afterEach, describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { withIntl } from '@/test/intl';
import type { LeasePayment } from '@/types/lease';

const { PAIEMENTS, REGLER } = vi.hoisted(() => ({
  PAIEMENTS: { data: { data: [] as LeasePayment[] } } as { data?: { data: LeasePayment[] }; isError?: boolean; error?: unknown; refetch?: () => void },
  REGLER: { mutateAsync: vi.fn(async (_v: unknown) => ({ data: {} })), isPending: false },
}));

vi.mock('@/lib/queries/leases', () => ({
  useLeasePayments: () => PAIEMENTS,
  useMarkLeasePaymentPaid: () => REGLER,
  // L'ancienne voie (création d'échéance), exposée pour que l'ablation — l'ancien dialogue remis —
  // rougisse sur ses assertions et non sur un export absent du mock.
  useCreateLeasePayment: () => REGLER,
}));

// P349.08 — l'avertissement a sa classe (`ReferenceDejaUtilisee.test.tsx`) ; ici, pas de client de requêtes.
vi.mock('@/components/payments/ReferenceDejaUtilisee', () => ({ ReferenceDejaUtilisee: () => null }));

import { LeasePaymentDialog } from '../LeasePaymentDialog';

function echeance(p: Partial<LeasePayment> & Pick<LeasePayment, 'id' | 'status'>): LeasePayment {
  return {
    reference_number: null,
    lease_id: 7,
    payer_id: 1,
    collector_id: null,
    amount: 250_000,
    currency: 'XOF',
    payment_method: null,
    payment_type: 'rent',
    period_start: '2026-05-01',
    period_end: '2026-05-31',
    due_date: '2026-05-05',
    paid_at: null,
    paid_amount: 0,
    remaining_amount: 250_000,
    late_fee_amount: null,
    late_fee_applied_at: null,
    late_fee_paid_at: null,
    late_fee_outstanding: 0,
    late_fee_payable_online: false,
    amount_due: 250_000,
    receipt_available: false,
    is_overdue: false,
    notes: null,
    created_at: '2026-04-01T00:00:00+00:00',
    ...p,
    // TCK-3011 (D2) — comme l'API (`GestesDuBail::echeanceEncaissable`) : la ligne dit si `mark-paid` l'encaisse.
    abilities: p.abilities ?? {
      pay: false,
      remind: false,
      record_payment: (p.payment_type ?? 'rent') !== 'deposit_refund' && ['pending', 'late', 'partially_paid'].includes(p.status),
    },
  };
}

function monter() {
  return render(withIntl(<LeasePaymentDialog leaseId={7} open onOpenChange={() => {}} />));
}

beforeEach(() => {
  // P324.05 — la date proposée dépend du jour ; seule l'horloge est figée.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-05-20T10:00:00Z') });
  REGLER.mutateAsync.mockClear();
  PAIEMENTS.isError = false;
  PAIEMENTS.data = { data: [
    echeance({ id: 11, status: 'paid', period_start: '2026-03-01', period_end: '2026-03-31' }),
    echeance({ id: 12, status: 'late', period_start: '2026-04-01', period_end: '2026-04-30' }),
    echeance({ id: 13, status: 'pending', period_start: '2026-05-01', period_end: '2026-05-31' }),
    echeance({ id: 14, status: 'cancelled', period_start: '2026-06-01', period_end: '2026-06-30' }),
    // TCK-3011 (D2) — une échéance en échec : `mark-paid` la refuse, l'API ne l'annonce pas encaissable.
    echeance({ id: 16, status: 'failed', period_start: '2026-07-01', period_end: '2026-07-31' }),
  ] };
});

afterEach(() => {
  vi.useRealTimers();
});

describe('LeasePaymentDialog — règle une échéance existante (TCK-681)', () => {
  it('ne propose que les échéances que la ligne dit encaissables (en attente ou en retard, jamais en échec)', async () => {
    const user = userEvent.setup();
    monter();

    await user.click(screen.getByRole('combobox', { name: /Échéance/ }));
    const options = await screen.findAllByRole('option');

    expect(options.map((o) => o.textContent)).toEqual([
      expect.stringContaining('1 avr. 2026'),
      expect.stringContaining('1 mai 2026'),
    ]);
  });

  it('règle l’échéance choisie par mark-paid, sans créer de ligne ni saisir de montant', async () => {
    const user = userEvent.setup();
    monter();

    expect(document.querySelector('input[name="amount"]')).toBeNull();

    await user.click(screen.getByRole('combobox', { name: /Échéance/ }));
    await user.click(await screen.findByRole('option', { name: /1 mai 2026/ }));
    await user.type(screen.getByLabelText('Référence / Reçu'), 'REC-42');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    await waitFor(() => expect(REGLER.mutateAsync).toHaveBeenCalledTimes(1));
    expect(REGLER.mutateAsync).toHaveBeenCalledWith({
      paymentId: 13,
      payment_method: 'cash',
      transaction_id: 'REC-42',
    });
  });

  it('sans échéance à régler, le dit et n’offre pas l’envoi', () => {
    PAIEMENTS.data = { data: [echeance({ id: 11, status: 'paid' })] };
    monter();

    expect(screen.getByText('Aucune échéance en attente sur ce bail.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toHaveProperty('disabled', true);
  });
});

/**
 * TCK-1825 (P183.03) — une restitution de caution se règle par son reversement : `mark-paid` la
 * refuse en 422 (`lease_payment.deposit_refund_paid_by_payout`, TCK-594). Le dialogue la proposait
 * comme un loyer, et, seule en attente, empêchait de dire qu'il n'y avait rien à régler.
 */
describe('LeasePaymentDialog — la restitution de caution n’est pas à régler ici (TCK-1825)', () => {
  it('ne propose pas une restitution de caution en attente', async () => {
    PAIEMENTS.data = { data: [
      echeance({ id: 13, status: 'pending', period_start: '2026-05-01', period_end: '2026-05-31' }),
      echeance({
        id: 15,
        status: 'pending',
        payment_type: 'deposit_refund',
        period_start: '2026-06-01',
        period_end: '2026-06-30',
      }),
    ] };
    const user = userEvent.setup();
    monter();

    await user.click(screen.getByRole('combobox', { name: /Échéance/ }));
    const options = await screen.findAllByRole('option');

    expect(options.map((o) => o.textContent)).toEqual([expect.stringContaining('1 mai 2026')]);
  });

  it('avec une restitution seule en attente, dit qu’il n’y a rien à régler', () => {
    PAIEMENTS.data = { data: [
      echeance({ id: 15, status: 'pending', payment_type: 'deposit_refund' }),
    ] };
    monter();

    expect(screen.getByText('Aucune échéance en attente sur ce bail.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toHaveProperty('disabled', true);
  });
});

describe('LeasePaymentDialog — échéances non lues (P269.09, TCK-3281)', () => {
  it('en échec : le dit et se relance, sans annoncer « aucune échéance »', async () => {
    const user = userEvent.setup();
    PAIEMENTS.data = undefined;
    PAIEMENTS.isError = true;
    PAIEMENTS.refetch = vi.fn();
    monter();

    expect(screen.queryByText('Aucune échéance en attente sur ce bail.')).toBeNull();
    expect(screen.getByRole('alert').textContent).toContain('Impossible de charger l');
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toHaveProperty('disabled', true);
    await user.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(PAIEMENTS.refetch).toHaveBeenCalledTimes(1);
  });

  it('pendant la lecture : pas de « aucune échéance » non plus', () => {
    PAIEMENTS.data = undefined;
    monter();
    expect(screen.queryByText('Aucune échéance en attente sur ce bail.')).toBeNull();
  });
});

describe('LeasePaymentDialog — la date de l’encaissement (P324.05, TCK-3760)', () => {
  const choisir = async (user: ReturnType<typeof userEvent.setup>, echeanceVoulue: RegExp) => {
    await user.click(screen.getByRole('combobox', { name: /Échéance/ }));
    await user.click(await screen.findByRole('option', { name: echeanceVoulue }));
  };

  beforeEach(() => {
    PAIEMENTS.data = { data: [
      echeance({ id: 12, status: 'late', period_start: '2026-04-01', period_end: '2026-04-30', due_date: '2026-04-05' }),
      echeance({ id: 13, status: 'pending' }),
    ] };
  });

  it('échéance du mois : la date du jour est visible', async () => {
    const user = userEvent.setup();
    monter();
    await choisir(user, /1 mai 2026/);
    expect(screen.getByLabelText(/^Date effective/)).toHaveTextContent('20 mai 2026');
  });

  it('échéance de plus d’un mois, date vide : le dialogue la réclame et n’envoie rien', async () => {
    const user = userEvent.setup();
    monter();
    await choisir(user, /1 avr. 2026/);
    expect(screen.getByLabelText(/^Date effective/)).not.toHaveTextContent('2026');
    expect(screen.getByText(/plus d’un mois/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    expect(await screen.findByText('La date est requise.')).toBeInTheDocument();
    expect(REGLER.mutateAsync).not.toHaveBeenCalled();
  });

  it('la date saisie part avec le règlement', async () => {
    const user = userEvent.setup();
    monter();
    await choisir(user, /1 avr. 2026/);
    await user.click(screen.getByLabelText(/^Date effective/));
    await user.click(await screen.findByRole('button', { name: /\b8 mai 2026/ }));
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));

    await waitFor(() => expect(REGLER.mutateAsync).toHaveBeenCalledWith({ paymentId: 12, payment_method: 'cash', paid_at: '2026-05-08' }));
  });

  it('un jour à venir ne se choisit pas, le jour même si (P349.02, TCK-4015)', async () => {
    const user = userEvent.setup();
    monter();
    await choisir(user, /1 mai 2026/);
    await user.click(screen.getByLabelText(/^Date effective/));
    expect(await screen.findByRole('button', { name: /\b21 mai 2026/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /\b20 mai 2026/ })).toBeEnabled();
  });
});

/** P349.07 (TCK-4017) — la caution et le premier loyer se distinguent, et l'écran dit pour qui l'argent est saisi. */
describe('LeasePaymentDialog — chaque échéance dit son type (P349.07)', () => {
  const choix = async (props: { typeDuBail?: string } = {}) => {
    PAIEMENTS.data = { data: [
      echeance({ id: 21, status: 'pending', payment_type: 'deposit', period_start: '2026-05-01', period_end: '2026-05-01' }),
      echeance({ id: 22, status: 'pending', period_start: '2026-05-01', period_end: '2026-05-31' }),
      echeance({ id: 23, status: 'pending', payment_type: 'charges', amount: 25_000, period_start: '2026-05-01', period_end: '2026-05-31' }),
    ] };
    const user = userEvent.setup();
    render(withIntl(<LeasePaymentDialog leaseId={7} open onOpenChange={() => {}} {...props} />));
    await user.click(screen.getByRole('combobox', { name: /Échéance/ }));
    const options = await screen.findAllByRole('option');
    return { user, options, textes: options.map((o) => (o.textContent ?? '').replace(/\s/g, ' ')) };
  };

  it('la caution (une seule date), le loyer du même montant et les charges ont trois libellés distincts', async () => {
    const { user, options, textes } = await choix();
    expect(textes).toEqual([
      'Caution · 1 mai 2026 · 250 000 F CFA',
      'Loyer · 1 mai 2026 → 31 mai 2026 · 250 000 F CFA',
      'Charges · 1 mai 2026 → 31 mai 2026 · 25 000 F CFA',
    ]);

    await user.click(options[1]!);
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await waitFor(() => expect(REGLER.mutateAsync).toHaveBeenCalledWith({ paymentId: 22, payment_method: 'cash' }));
  });

  it('sur une vente, la caution se lit « Acompte » (ADR-0151)', async () => {
    const { textes } = await choix({ typeDuBail: 'sale' });
    expect(textes[0]).toBe('Acompte · 1 mai 2026 · 250 000 F CFA');
  });

  it('nomme la personne et le bien quand l’écran les donne, rien quand le nom n’est pas servi', () => {
    const { unmount } = render(withIntl(<LeasePaymentDialog leaseId={7} open onOpenChange={() => {}} personne="Fatou Wade" bien="Villa Ngor" />));
    expect(screen.getByText('Fatou Wade · Villa Ngor')).toBeTruthy();
    unmount();
    render(withIntl(<LeasePaymentDialog leaseId={7} open onOpenChange={() => {}} bien="Villa Ngor" />));
    expect(screen.queryByText(/Villa Ngor/)).toBeNull();
  });
});
