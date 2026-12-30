/** P349.08 (TCK-4019) — la date de l'acompte, et la référence déjà utilisée, signalée avant l'envoi sans bloquer. */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BookingPaymentDialog } from '@/components/bookings/BookingPaymentDialog';
import { LeasePaymentDialog } from '@/components/leases/LeasePaymentDialog';
import fr from '@/messages/fr.json';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);

const api = doublerLApi();
const SIGNAL = fr.payments.saisie.referenceDejaUtilisee;
const ENCAISSER = '/api/bookings/7/payments';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-05-20T10:00:00Z') });
  api.sur('POST', ENCAISSER, { data: { id: 1 } });
});
afterEach(() => {
  vi.useRealTimers();
});

const ouvrir = () => rendre(<BookingPaymentDialog bookingId={7} open onOpenChange={() => {}} restant={50_000} />);

describe('la feuille de l’acompte', () => {
  it('montre la date du jour, grise le lendemain, et n’envoie pas la date du jour même', async () => {
    const user = userEvent.setup();
    ouvrir();
    const date = screen.getByLabelText(/^Date effective/);
    expect(date).toHaveTextContent('20 mai 2026');
    await user.click(date);
    expect((await screen.findByRole('button', { name: /21 mai 2026/ }))).toBeDisabled();
    await user.keyboard('{Escape}');

    await user.click(screen.getByRole('button', { name: /^Enregistrer/ }));
    await waitFor(() => expect(api.appels(ENCAISSER)).toHaveLength(1));
    expect(api.appels(ENCAISSER)[0]!.corps).not.toHaveProperty('paid_at');
  });

  it('un acompte reçu un autre jour part avec sa date', async () => {
    const user = userEvent.setup();
    ouvrir();
    await user.click(screen.getByLabelText(/^Date effective/));
    await user.click(await screen.findByRole('button', { name: /\b4 mai 2026/ }));
    await user.click(screen.getByRole('button', { name: /^Enregistrer/ }));
    await waitFor(() => expect(api.appels(ENCAISSER)).toHaveLength(1));
    expect(api.appels(ENCAISSER)[0]!.corps).toMatchObject({ paid_at: '2026-05-04' });
  });

  it('une référence déjà utilisée est dite avant l’envoi, qui reste possible', async () => {
    api.sur('GET', '/api/bookings/7/payment-reference', { data: { already_used: true } });
    const user = userEvent.setup();
    ouvrir();
    const feuille = within(screen.getByRole('dialog'));
    expect(feuille.queryByText(SIGNAL)).toBeNull();
    await user.type(feuille.getByRole('textbox', { name: fr.bookings.feuilles.paiement.reference }), 'VIR-1');
    expect(await feuille.findByText(SIGNAL)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Enregistrer/ }));
    await waitFor(() => expect(api.appels(ENCAISSER)).toHaveLength(1));
    expect(api.appels(ENCAISSER)[0]!.corps).toMatchObject({ transaction_id: 'VIR-1' });
  });
});

describe('le loyer reçu', () => {
  it('signale de même une référence déjà utilisée, et se tait sur une référence neuve', async () => {
    api.sur('GET', '/api/leases/4/payments', { data: [], meta: { total: 0, current_page: 1, last_page: 1, per_page: 100 } });
    api.sur('GET', '/api/leases/4/payment-reference', (a: { requete: URLSearchParams }) => ({ data: { already_used: a.requete.get('transaction_id') === 'VIR-1' } }));
    const user = userEvent.setup();
    rendre(<LeasePaymentDialog leaseId={4} open onOpenChange={() => {}} />);
    const champ = screen.getByLabelText(fr.lease.payment.reference);
    await user.type(champ, 'VIR-1');
    expect(await screen.findByText(SIGNAL)).toBeInTheDocument();
    await user.type(champ, '2');
    await waitFor(() => expect(api.appels('/api/leases/4/payment-reference').length).toBeGreaterThan(1));
    expect(screen.queryByText(SIGNAL)).toBeNull();
  });
});
