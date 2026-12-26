/**
 * TCK-3245 (P267.06) — la fiche d'une demande dont le bien est supprimé : le personnel et le bailleur lisent pourquoi
 * elle ne s'accepte plus, le client lit seulement que le bien n'est plus disponible, et rien ne s'y paie.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { withIntl } from '@/test/intl';
import fr from '@/messages/fr.json';
import { ToastProvider } from '@/components/ui/toast';
import { useAuth } from '@/context/AuthContext';
import { ApiError } from '@/lib/api';
import { useBooking } from '@/lib/queries/bookings';
import { permis } from './abilities-de-test';
import { BookingDetail } from '../BookingDetail';

// TCK-2963 — le bloc de la salle ouvre sa conversation (React Query) : hors du propos de ce test.
vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('@/components/messages/salle/BlocDeLaSalle', () => ({ BlocDeLaSalle: () => null }));
const geste = vi.hoisted(() => ({ repondre: vi.fn(), payer: vi.fn() }));
vi.mock('@/hooks/useMatchesMedia', () => ({ useMatchesMedia: () => true }));
vi.mock('@/hooks/usePersonnelActif', () => ({ usePersonnelActif: () => false, useAgenceDuPersonnelActif: () => null }));
vi.mock('@/hooks/useMinuteCourante', () => ({ useMinuteCourante: () => new Date('2026-11-15T10:00:00Z') }));
vi.mock('@/context/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('@/hooks/usePaymentProviders', () => ({ usePaymentProviders: () => ({ providers: ['wave'] }) }));
vi.mock('@/lib/queries/bookings', () => ({
  useBooking: vi.fn(),
  useCancelBooking: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useConfirmBooking: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useRejectBooking: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useCreateBookingPayment: () => ({ mutateAsync: geste.payer, isPending: false }),
  useRefundBookingPayment: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

vi.mock('@/lib/queries/booking-gestes-du-client', () => ({
  PIECE_DU_DOSSIER_ACCEPT: 'application/pdf',
  PIECE_DU_DOSSIER_MAX_OCTETS: 10 * 1024 * 1024,
  useDeposerUnePiece: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useRepondreALaContreOffre: () => ({ mutateAsync: geste.repondre, isPending: false }),
}));
const DOSSIER_3_SUR_4 = {
  data: {
    received: 3,
    required: 4,
    missing: ['employment_certificate'],
    pieces: [{ piece: 'employment_certificate', required: true, received: false, received_at: null, requested_at: null, document: null }],
  },
};
vi.mock('@/lib/queries/booking-dossier', () => ({
  useDossierDeLaReservation: () => ({ data: DOSSIER_3_SUR_4, isPending: false, isError: false, refetch: vi.fn() }),
  useDemanderUnePiece: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useAutresCandidaturesDuBien: () => ({ data: { data: [] } }),
  useVisitesDuClient: () => ({ data: { data: [] } }),
}));
vi.mock('@/lib/queries/booking-counter-offer', () => ({ useContreProposer: () => ({ mutateAsync: vi.fn(), isPending: false }) }));

const EN_ATTENTE = {
  agency_id: 5, status: 'pending', reference_number: 'RES-1', currency: 'XOF', created_at: '2026-11-01T10:00:00Z',
  customer_id: 3, customer: { id: 3, user_id: 40, first_name: 'Awa', last_name: 'Diop' },
  booking_payments: [], counter_offer: null, awaiting: null, property_id: 9, property: null, property_deleted: true,
};
const SEJOUR = { ...EN_ATTENTE, id: 1, kind: 'stay', total_amount: 110_000, deposit_amount: 33_000, start_date: '2026-11-19', end_date: '2026-11-21' };
// TCK-3203 — la ligne porte son aptitude ; accordée dans les deux cas, pour que l'écran seul réponde du bien supprimé.
const ACOMPTE = { id: 77, amount: 33_000, currency: 'XOF', payment_type: 'deposit', status: 'pending', created_at: '2026-11-15T09:00:00Z', abilities: { pay: true } };
const EN_PLACE = {
  property_deleted: false,
  property: { id: 9, title: 'Duplex vue mer', slug: 'duplex', price: 55_000, currency: 'XOF', contract_type: 'rent', location: null, main_photo_url: null },
};
const OFFRE = {
  ...EN_ATTENTE, id: 4, kind: 'offer', total_amount: 85_000_000, awaiting: 'customer', abilities: permis('answer_counter_offer', 'cancel'),
  counter_offer: { id: 9, amount: 90_000_000, message: null, valid_until: '2026-11-18', status: 'pending', created_at: '2026-11-14T10:00:00Z', responded_at: null },
};
const T = fr.bookings;
const CLIENT = 40;
const AGENT = 12;

function rendre(booking: Record<string, unknown>, lecteur: number) {
  vi.mocked(useAuth).mockReturnValue({ user: { id: lecteur, roles: [] }, token: 'tok' } as unknown as ReturnType<typeof useAuth>);
  vi.mocked(useBooking).mockReturnValue({ data: { data: booking }, isLoading: false, isError: false } as unknown as ReturnType<typeof useBooking>);
  return render(
    withIntl(
      <QueryClientProvider client={new QueryClient()}>
        <ToastProvider>
          <BookingDetail bookingId={Number(booking.id)} />
        </ToastProvider>
      </QueryClientProvider>,
    ),
  );
}
const refus = () => new ApiError(422, { code: 'booking.property_deleted', message: T.fiche.bienSupprime });

describe('BookingDetail — le bien de la demande est supprimé (TCK-3245)', () => {
  beforeEach(() => {
    geste.repondre.mockReset();
    geste.payer.mockReset();
  });

  it('le personnel lit pourquoi, et peut encore refuser', () => {
    rendre({ ...SEJOUR, abilities: permis('reject', 'cancel') }, AGENT);
    expect(screen.getByText(T.fiche.bienSupprime)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: T.detail.actions.accept })).toBeNull();
    expect(screen.getAllByRole('button', { name: T.detail.actions.reject }).length).toBeGreaterThan(0);
  });

  it.each([
    ['supprimé', {}, 0],
    ['en place', EN_PLACE, 1],
  ])('le client, bien %s : la phrase et « Payer en ligne » s’excluent', (_, bien, boutons) => {
    rendre({ ...SEJOUR, ...bien, booking_payments: [ACOMPTE], abilities: permis('cancel') }, CLIENT);
    expect(screen.queryAllByRole('button', { name: fr.payments.gateway.button.payOnline })).toHaveLength(boutons);
    expect(screen.queryAllByText(T.client.bienSupprime)).toHaveLength(1 - boutons);
    expect(screen.queryByText(T.fiche.bienSupprime)).toBeNull();
  });

  it('la contre-offre du client se décline et ne s’accepte plus', () => {
    rendre(OFFRE, CLIENT);
    expect(screen.getAllByText(T.client.bienSupprime)).toHaveLength(1);
    expect(screen.queryByRole('button', { name: T.client.actions.accepter })).toBeNull();
    expect(screen.getByRole('button', { name: T.client.actions.decliner })).toBeInTheDocument();
  });

  it.each([
    ['sold', 0],
    ['archived', 0],
    ['available', 1],
  ])('bien %s (TCK-3769) : « Accepter » la contre-offre présent %i fois, « Décliner » toujours', (status, accepter) => {
    rendre({ ...OFFRE, ...EN_PLACE, property: { ...EN_PLACE.property, status } }, CLIENT);
    expect(screen.queryAllByRole('button', { name: T.client.actions.accepter })).toHaveLength(accepter);
    expect(screen.queryAllByText(T.client.bienSupprime)).toHaveLength(1 - accepter);
    expect(screen.getByRole('button', { name: T.client.actions.decliner })).toBeInTheDocument();
  });

  it('le bien est vendu entre la lecture et l’acceptation : le client lit la même phrase (TCK-3769)', async () => {
    geste.repondre.mockRejectedValue(new ApiError(422, { code: 'booking.property_unavailable', message: 'x' }));
    rendre({ ...OFFRE, ...EN_PLACE }, CLIENT);
    fireEvent.click(screen.getByRole('button', { name: T.client.actions.accepter }));
    expect(await screen.findByRole('alert')).toHaveTextContent(T.client.bienSupprime);
  });

  it('le bien part entre la lecture et le geste : le client ne lit jamais la consigne donnée à l’agence', async () => {
    geste.payer.mockRejectedValue(refus());
    rendre({ ...SEJOUR, ...EN_PLACE, abilities: permis('pay', 'cancel') }, CLIENT);
    fireEvent.click(screen.getByRole('button', { name: T.detail.payCta.deposit }));
    expect(await screen.findByRole('alert')).toHaveTextContent(T.client.bienSupprime);
  });
});
