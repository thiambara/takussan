/**
 * « Payer en ligne » sur un paiement attendu suit l'aptitude de la LIGNE (`booking_payments[].abilities.pay`,
 * ADR-0139), jamais le statut seul : le personnel et le bailleur voyaient le bouton (TCK-3203, P257.08).
 */
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { withIntl } from '@/test/intl';
import fr from '@/messages/fr.json';
import { ToastProvider } from '@/components/ui/toast';
import { useBooking } from '@/lib/queries/bookings';
import { BookingDetail } from '../BookingDetail';
import { permis } from './abilities-de-test';

const lecture = vi.hoisted(() => ({ fournisseurs: vi.fn() }));
vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('@/components/messages/salle/BlocDeLaSalle', () => ({ BlocDeLaSalle: () => null }));
vi.mock('@/hooks/usePersonnelActif', () => ({ usePersonnelActif: () => true, useAgenceDuPersonnelActif: () => 1 }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: { id: 7, roles: ['agent'] }, token: 'jeton' }) }));
vi.mock('@/hooks/usePaymentProviders', () => ({
  usePaymentProviders: (type: string, id: number | null) => {
    lecture.fournisseurs(type, id);
    return { providers: ['wave'] };
  },
}));
vi.mock('@/components/payments/PaymentProviderPicker', () => ({ PaymentProviderPicker: () => null }));
vi.mock('@/lib/queries/bookings', () => ({
  useBooking: vi.fn(),
  useCancelBooking: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useConfirmBooking: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useRejectBooking: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useCreateBookingPayment: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

function rendre(abilities: { pay: boolean } | undefined, status = 'pending') {
  vi.mocked(useBooking).mockReturnValue({
    data: {
      data: {
        id: 1, agency_id: 5, status: 'confirmed', kind: 'stay', reference_number: 'BK-1', notes: null, abilities: permis(),
        property: { id: 2, title: 'Villa', slug: 'villa' }, customer: { user_id: 999 },
        booking_payments: [{ id: 44, amount: 50_000, currency: 'XOF', status, payment_type: 'deposit', payment_method: null, created_at: '2026-09-01T10:00:00+00:00', transaction_id: null, abilities }],
      },
    },
    isLoading: false,
    isError: false,
  } as unknown as ReturnType<typeof useBooking>);
  render(withIntl(<ToastProvider><BookingDetail bookingId={1} /></ToastProvider>));
}

const bouton = () => screen.queryByRole('button', { name: fr.payments.gateway.button.payOnline });

describe('BookingDetail — « Payer en ligne » suit `abilities.pay` de la ligne', () => {
  beforeEach(() => vi.clearAllMocks());

  it('offert quand l’API l’accorde ; les fournisseurs sont lus sur cette ligne', () => {
    rendre({ pay: true });
    expect(bouton()).toBeInTheDocument();
    expect(lecture.fournisseurs).toHaveBeenLastCalledWith('booking-payments', 44);
  });

  it.each([[{ pay: false }], [undefined]])('absent sinon (%o), et les fournisseurs, que l’API refuserait, ne sont pas lus', (abilities) => {
    rendre(abilities);
    expect(bouton()).toBeNull();
    expect(lecture.fournisseurs).toHaveBeenLastCalledWith('booking-payments', null);
  });

  it('un paiement en échec ne porte pas un second bouton : « Payer l’acompte » le reprend', () => {
    rendre({ pay: true }, 'failed');
    expect(bouton()).toBeNull();
  });
});
