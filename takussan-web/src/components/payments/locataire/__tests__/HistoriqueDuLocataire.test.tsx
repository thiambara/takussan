/**
 * L'historique des paiements du client : la pièce que chaque ligne offre, et où elle mène.
 *
 * TCK-3682 (P320.06) — un paiement de réservation payé a son reçu (`GET /api/booking-payments/{id}/receipt`),
 * et « Réservation » mène à la réservation.
 */
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import type { PaymentHistoryRow } from '@/types/invoice';

import { HistoriqueDuLocataire } from '../HistoriqueDuLocataire';

const api = doublerLApi();

function reservation(surcharge: Partial<PaymentHistoryRow> = {}): PaymentHistoryRow {
  return {
    source: 'booking',
    id: 31,
    reference_number: 'BPY-7K2',
    amount: 30_000,
    currency: 'XOF',
    payment_method: 'wave',
    payment_type: 'advance',
    status: 'paid',
    paid_amount: 30_000,
    remaining_amount: 0,
    date: '2026-12-01T00:00:00Z',
    paid_at: '2026-12-01T09:00:00Z',
    booking_id: 8,
    lease_id: null,
    property_id: 3,
    customer_id: 4,
    created_at: '2026-12-01T00:00:00Z',
    ...surcharge,
  };
}

const telephone = () => within(screen.getByTestId('historique-client'));
const bureau = () => within(screen.getByTestId('historique-client-table'));

describe('HistoriqueDuLocataire — un paiement de réservation (TCK-3682)', () => {
  let noms: string[];
  beforeEach(() => {
    noms = [];
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:recu', revokeObjectURL: () => undefined }));
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      noms.push(this.download);
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each([
    ['téléphone', telephone, 'Reçu'],
    ['bureau', bureau, 'Reçu PDF'],
  ])('payé, au %s : le bouton demande le reçu de ce paiement', async (_ou, vue, nom) => {
    api.sur('GET', '/api/booking-payments/31/receipt', {});
    rendre(<HistoriqueDuLocataire lignes={[reservation()]} />);

    fireEvent.click(vue().getByRole('button', { name: nom }));

    await waitFor(() => expect(noms).toEqual(['recu-BPY-7K2.pdf']));
    expect(api.appels('/api/booking-payments/31/receipt')).toHaveLength(1);
  });

  it.each(['pending', 'cancelled', 'failed'])('%s : aucun reçu', (status) => {
    rendre(<HistoriqueDuLocataire lignes={[reservation({ status })]} />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  // TCK-3744 (P320.03) — le reçu porte la somme rendue : il reste servi une fois tout remboursé.
  it('remboursé : le reçu reste là', () => {
    rendre(<HistoriqueDuLocataire lignes={[reservation({ status: 'refunded' })]} />);
    expect(telephone().getByRole('button', { name: 'Reçu' })).toBeInTheDocument();
  });

  it('un loyer remboursé n’a toujours pas de quittance', () => {
    rendre(<HistoriqueDuLocataire lignes={[reservation({ source: 'lease', payment_type: 'rent', booking_id: null, lease_id: 9, status: 'refunded' })]} />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('« Réservation » mène à la réservation, au téléphone comme au bureau', () => {
    rendre(<HistoriqueDuLocataire lignes={[reservation()]} />);
    for (const vue of [telephone, bureau]) {
      expect(vue().getByRole('link', { name: 'Réservation' })).toHaveAttribute('href', '/app/bookings/8');
    }
  });

  it('sans `booking_id`, « Réservation » reste un texte', () => {
    rendre(<HistoriqueDuLocataire lignes={[reservation({ booking_id: null })]} />);
    expect(telephone().getByText('Réservation')).toBeInTheDocument();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('un loyer payé garde sa quittance, sans lien', () => {
    rendre(<HistoriqueDuLocataire lignes={[reservation({ source: 'lease', payment_type: 'rent', booking_id: null, lease_id: 9, period_start: '2026-12-01' })]} />);
    expect(telephone().getByRole('button', { name: 'Quittance' })).toBeInTheDocument();
    expect(screen.queryByRole('link')).toBeNull();
  });
});
