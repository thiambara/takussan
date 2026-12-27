/** TCK-4049 (P353.03, ADR-0160) — encaisser à la main pendant qu'un paiement en ligne est ouvert demande un motif. */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import fr from '@/messages/fr.json';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import { BookingPaymentDialog } from '../BookingPaymentDialog';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);

const api = doublerLApi();
const CHEMIN = '/api/bookings/7/payments';
const t = fr.bookings.feuilles.paiement.passerOutre;

describe('BookingPaymentDialog', () => {
  it('dit le paiement en ligne en cours, puis enregistre avec le motif', async () => {
    const user = userEvent.setup({ delay: null, pointerEventsCheck: 0 });
    const onOpenChange = vi.fn();
    api.parDefaut({ data: [] });
    api.refuser('POST', CHEMIN, 409, {
      code: 'payment.checkout_in_progress',
      message: 'refus',
      checkout: { amount: 30000, currency: 'XOF', retry_after: '2026-12-27T10:30:00+00:00' },
    });
    rendre(<BookingPaymentDialog bookingId={7} open onOpenChange={onOpenChange} restant={100000} typeParDefaut="advance" />);

    await user.click(await screen.findByRole('button', { name: /Enregistrer/ }));
    expect(await screen.findByText(t.titre)).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toHaveTextContent(/30.000/);
    expect(onOpenChange).not.toHaveBeenCalled();

    api.sur('POST', CHEMIN, { data: { id: 1 } });
    await user.click(screen.getByLabelText(t.confirmer));
    await user.type(screen.getByLabelText(t.motif), 'Espèces au guichet');
    await user.click(screen.getByRole('button', { name: t.enregistrer }));

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(api.appels(CHEMIN).at(-1)?.corps).toMatchObject({
      amount: 100000, payment_type: 'advance', override_open_checkout: true, override_reason: 'Espèces au guichet',
    });
  });
});
