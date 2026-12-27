/**
 * TCK-3742 (P320.02) — un paiement arrivé après la fermeture d'une réservation : le client lit « Remboursement
 * en cours », l'agence constate le remboursement, et le geste ne s'offre qu'à qui l'API l'accorde.
 */
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import fr from '@/messages/fr.json';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import type { Booking } from '@/types/booking';

import { permis } from './abilities-de-test';
import { BookingRefundPanel } from '../BookingRefundPanel';

const api = doublerLApi();
const t = fr.bookings.detail.refund;

const reservation = (refundDuplicate: boolean) =>
  ({
    id: 1,
    status: 'cancelled',
    refund_status: 'pending',
    abilities: permis(),
    booking_payments: [
      { id: 41, booking_id: 1, amount: 30000, currency: 'XOF', payment_type: 'deposit', status: 'cancelled', created_at: '2026-10-01T10:00:00Z', refundable: false, duplicate_refund_pending: true, abilities: { pay: false, refund_duplicate: refundDuplicate } },
    ],
  }) as unknown as Booking;

describe('BookingRefundPanel — un encaissement après la fermeture (TCK-3742)', () => {
  it('l’agence constate le remboursement', async () => {
    api.sur('POST', '/api/booking-payments/41/duplicate-refunded', { data: { id: 41 } });
    rendre(<BookingRefundPanel booking={reservation(true)} locale="fr" isCustomer={false} />);
    expect(screen.getByText(t.doublonDescription)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: t.doublonAction }));
    await waitFor(() => expect(api.appels('/api/booking-payments/41/duplicate-refunded')).toHaveLength(1));
  });

  it('le client lit « Remboursement en cours », sans geste', () => {
    rendre(<BookingRefundPanel booking={reservation(false)} locale="fr" isCustomer />);
    expect(screen.getByText(t.pendingTitle)).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('encaissé par Takussan : l’agence lit qu’elle n’a rien à faire (P352.01)', () => {
    const booking = reservation(false);
    booking.booking_payments![0].duplicate_refund_by_platform = true;
    rendre(<BookingRefundPanel booking={booking} locale="fr" isCustomer={false} />);
    expect(screen.getByText(t.doublonParTakussan)).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
