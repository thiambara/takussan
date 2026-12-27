import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import fr from '@/messages/fr.json';
import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';

import { permis } from './abilities-de-test';
import { BookingDetail } from '../BookingDetail';

/**
 * P349.06 (ADR-0158, point 1) — « Saisi par erreur » sur la ligne d'un paiement entré à la main : le geste suit
 * `abilities.annul`, exige un motif, et part vers `/annul`, jamais vers le remboursement.
 */
vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('@/components/messages/salle/BlocDeLaSalle', () => ({ BlocDeLaSalle: () => null }));
vi.mock('@/hooks/usePersonnelActif', () => ({ usePersonnelActif: () => true, useAgenceDuPersonnelActif: () => 5 }));

const api = doublerLApi();
api.parDefaut({ data: [], meta: { current_page: 1, last_page: 1, per_page: 20, total: 0 } });
const t = fr.bookings.detail.saisiParErreur;

async function ouvrir(annul: boolean) {
  api.sur('GET', '/api/bookings/7', {
    data: {
      id: 7, agency_id: 5, kind: 'offer', status: 'confirmed', source: 'staff', reference_number: 'OFF-7', total_amount: 300_000,
      currency: 'XOF', created_at: '2026-11-11T16:40:00Z', customer_id: 3,
      customer: { id: 3, user_id: 40, first_name: 'Ibrahima', last_name: 'Sarr', phone: '+221765402791' },
      property: { id: 9, title: 'Villa', slug: 'villa', price: 300_000, currency: 'XOF', contract_type: 'sale', main_photo_url: null },
      booking_payments: [
        { id: 41, booking_id: 7, amount: 50_000, currency: 'XOF', payment_type: 'deposit', payment_method: 'cash', status: 'paid', paid_at: '2026-11-12T10:00:00Z', created_at: '2026-11-12T10:00:00Z', transaction_id: null, abilities: { pay: false, annul } },
      ],
      counter_offer: null, awaiting: null, abilities: permis(),
    },
  });
  rendre(<BookingDetail bookingId={7} />);
  await screen.findAllByText(/50\s000/);
}

describe('BookingDetail — un paiement saisi par erreur (P349.06)', () => {
  it('annule la saisie avec son motif, sans passer par le remboursement', async () => {
    api.sur('POST', '/api/booking-payments/41/annul', { data: { id: 41 } });
    await ouvrir(true);

    fireEvent.click(screen.getByRole('button', { name: t.action }));
    const feuille = within(await screen.findByRole('dialog'));
    expect(feuille.getByText(/ne comptera plus/)).toBeInTheDocument();
    fireEvent.change(feuille.getByRole('textbox'), { target: { value: 'Montant du mauvais client' } });
    fireEvent.click(feuille.getByRole('button', { name: t.confirmer }));

    await waitFor(() => expect(api.appels('/api/booking-payments/41/annul')).toHaveLength(1));
    expect(api.appels('/api/booking-payments/41/annul')[0]!.corps).toEqual({ reason: 'Montant du mauvais client' });
    expect(api.appels('/api/booking-payments/41/refund')).toHaveLength(0);
  });

  it('ne s’offre pas quand l’API le refuse', async () => {
    await ouvrir(false);
    expect(screen.queryByRole('button', { name: t.action })).toBeNull();
  });
});
