import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { withIntl } from '@/test/intl';

/**
 * P48.03 (TCK-2352) — le bail tiré d'une candidature : `/app/leases/new?booking_id=…` préremplit
 * le bien, le locataire (le client de la réservation), les dates et le loyer, et envoie
 * `booking_id`. Les parties ne se choisissent plus : l'API refuse un autre locataire.
 *
 * Références stables (`vi.hoisted`), comme dans `CreateLeaseForm.test.tsx` (TCK-564).
 */
const { BIENS, CLIENTS, AUTH, ROUTEUR, MUTATION, RESERVATION } = vi.hoisted(() => ({
  // TCK-997 — les options de bien portent leur titulaire (`include=owner`) : c'est lui que le bail nomme.
  BIENS: { data: [{ id: 2, title: 'Villa Almadies', user_id: 7, owner: { id: 7, name: 'Bineta Sarr' } }] },
  CLIENTS: { data: [] },
  AUTH: { user: { id: 4, full_name: 'Moussa Fall' } },
  ROUTEUR: { push: () => {}, back: () => {} },
  MUTATION: { mutateAsync: vi.fn(async (_valeurs: unknown) => ({ data: { id: 1 } })) },
  RESERVATION: {
    data: {
      data: {
        id: 7,
        property_id: 2,
        customer_id: 21,
        status: 'confirmed',
        reference_number: 'BK-7',
        start_date: '2099-01-01T00:00:00.000000Z',
        end_date: '2099-12-31T00:00:00.000000Z',
        property: { id: 2, title: 'Villa Almadies', slug: 'villa', price: 250_000, currency: 'XOF', contract_type: 'rent' },
        customer: { id: 21, user_id: null, first_name: 'Awa', last_name: 'Diop' },
      },
    },
    isLoading: false,
    isError: false,
  },
}));

vi.mock('@/hooks/useWizardDraft', () => import('@/test/doublure-sans-brouillon'));
vi.mock('next/navigation', () => ({ useRouter: () => ROUTEUR }));
vi.mock('@/context/AuthContext', () => ({ useAuth: () => AUTH }));
vi.mock('@/lib/queries/leases', async () => ({
  useCreateLease: () => MUTATION,
  useLeasePropertyOptions: () => ({ data: BIENS, isLoading: false }),
  useLeaseCustomerOptions: () => ({ data: CLIENTS, isLoading: false }),
  // TCK-2643 — les défauts du bien, le locataire lu par son id, et l'envoi à la signature.
  useLeaseDefaults: (await import('@/test/doublure-reglages-de-bail')).reglagesDeBailLus,
  useLeaseCustomer: () => ({ data: undefined }),
  useDemanderLaSignature: () => ({ mutateAsync: async () => ({ data: {} }) }),
}));
vi.mock('@/lib/queries/bookings', () => ({ useBooking: () => RESERVATION }));

import { ApiError } from '@/lib/api';
import { termesDuBailRepris } from '@/lib/reservations/candidature';
import type { Booking } from '@/types/booking';
import { CreateLeaseForm } from '../CreateLeaseForm';

describe('CreateLeaseForm — depuis une réservation (P48.03)', () => {
  it('nomme la réservation et ses parties, sans choix de bien ni de locataire', () => {
    render(withIntl(<CreateLeaseForm bookingId={7} />));

    expect(screen.getByText(/BK-7/)).toBeInTheDocument();
    expect(screen.getByText('Villa Almadies')).toBeInTheDocument();
    expect(screen.getByText('Awa Diop')).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: /^Bien/ })).toBeNull();
    expect(document.getElementById('field-tenant_id')).toBeNull();
  });

  it('nomme le titulaire du bien comme bailleur, jamais qui saisit le bail (TCK-997)', () => {
    render(withIntl(<CreateLeaseForm bookingId={7} />));

    expect(screen.getByText('Bailleur : Bineta Sarr')).toBeInTheDocument();
    expect(screen.queryByText(/Moussa Fall/)).toBeNull();
  });

  it('envoie le bail prérempli avec la réservation', async () => {
    const user = userEvent.setup();
    render(withIntl(<CreateLeaseForm bookingId={7} />));

    await user.click(screen.getByRole('button', { name: 'Créer le brouillon' }));

    await waitFor(() => expect(MUTATION.mutateAsync).toHaveBeenCalledTimes(1));
    expect(MUTATION.mutateAsync.mock.calls[0]![0]).toMatchObject({
      property_id: 2,
      tenant_id: 21,
      booking_id: 7,
      start_date: '2099-01-01',
      end_date: '2099-12-31',
      monthly_rent: 250_000,
    });
  });
});

/** TCK-3695 (P309.01) — le bailleur ne lit pas la fiche du candidat (`useLeaseCustomer` sans donnée) : la réservation le nomme. */
describe('CreateLeaseForm — le locataire lu sur la réservation (P309.01)', () => {
  const initiale = RESERVATION.data;
  afterEach(() => {
    RESERVATION.data = initiale;
  });

  it.each([
    [null, true],
    [30, false],
  ])('compte %s : la signature fermée = %s, le locataire nommé', (compte, fermee) => {
    RESERVATION.data = { data: { ...initiale.data, customer: { ...initiale.data.customer, user_id: compte } } } as typeof initiale;
    render(withIntl(<CreateLeaseForm bookingId={7} />));

    expect(screen.getAllByText(/^Awa Diop · bailleur/).length).toBeGreaterThan(0);
    for (const bouton of screen.getAllByRole('button', { name: /Envoyer à la signature/ })) {
      expect((bouton as HTMLButtonElement).disabled).toBe(fermee);
    }
  });
});

/** P281.09 (TCK-3373) — un lien gardé ou un brouillon rouvert après l'annulation : l'API refuserait l'envoi. */
describe('CreateLeaseForm — depuis une candidature close (P281.09)', () => {
  const initiale = RESERVATION.data;
  const candidature = (status: string, kind = 'application') => {
    RESERVATION.data = { data: { ...initiale.data, kind, status } } as typeof initiale;
  };
  const avis = () => document.querySelector('[data-slot="candidature-close"]');
  afterEach(() => {
    RESERVATION.data = initiale;
  });

  it.each([
    ['cancelled', 'application'],
    ['rejected', 'application'],
    ['expired', 'application'],
    ['cancelled', 'offer'],
  ])('%s (%s) : le dit dès l’ouverture et mène au formulaire vierge', (status, kind) => {
    candidature(status, kind);
    render(withIntl(<CreateLeaseForm bookingId={7} />));

    expect(avis()).toHaveTextContent('La demande BK-7 est close');
    expect(screen.getByRole('link', { name: 'Créer un contrat sans elle' })).toHaveAttribute('href', '/app/leases/new');
    expect(screen.queryByRole('button', { name: 'Créer le brouillon' })).toBeNull();
  });

  it.each([
    ['application', 'confirmed'],
    ['application', 'pending'],
    ['application', 'completed'],
    ['stay', 'cancelled'],
  ])('%s %s : le formulaire, sans avis', (kind, status) => {
    candidature(status, kind);
    render(withIntl(<CreateLeaseForm bookingId={7} />));

    expect(avis()).toBeNull();
    expect(screen.getByRole('button', { name: 'Créer le brouillon' })).toBeInTheDocument();
  });

  it('close pendant la saisie : l’avis s’ajoute, le formulaire et la saisie restent', async () => {
    const user = userEvent.setup();
    candidature('confirmed');
    const { rerender } = render(withIntl(<CreateLeaseForm bookingId={7} />));
    const clauses = document.getElementById('field-terms') as HTMLTextAreaElement;
    await user.type(clauses, 'Sans animaux');

    candidature('cancelled');
    rerender(withIntl(<CreateLeaseForm bookingId={7} />));

    expect(avis()).not.toBeNull();
    expect(document.getElementById('field-terms')).toBe(clauses);
    expect(clauses).toHaveValue('Sans animaux');
  });

  it('le refus de l’API sur `booking_id` se lit au formulaire, qui n’a pas de champ à ce nom', async () => {
    const user = userEvent.setup();
    MUTATION.mutateAsync.mockRejectedValueOnce(new ApiError(422, { message: 'x', errors: { booking_id: ['Cette candidature est close.'] } }));
    render(withIntl(<CreateLeaseForm bookingId={7} />));

    await user.click(screen.getByRole('button', { name: 'Créer le brouillon' }));

    expect(await screen.findByText('Cette candidature est close.')).toBeInTheDocument();
  });
});

/** TCK-4089 (P389.03) — l'offre acceptée donne au contrat son prix convenu, jamais celui de l'annonce. */
describe('CreateLeaseForm — depuis une offre d’achat acceptée', () => {
  const initiale = RESERVATION.data;
  afterEach(() => {
    RESERVATION.data = initiale;
  });

  it('le prix de vente est celui de l’offre', () => {
    const offre = {
      ...initiale.data,
      kind: 'offer',
      total_amount: 42_000_000,
      property: { ...initiale.data.property, price: 45_000_000, contract_type: 'sale' },
    };
    RESERVATION.data = { data: offre } as unknown as typeof initiale;

    expect(termesDuBailRepris(offre as unknown as Booking)).toEqual({ sale_price: 42_000_000 });
    expect(termesDuBailRepris({ ...offre, status: 'pending' } as unknown as Booking)).toEqual({});
    render(withIntl(<CreateLeaseForm bookingId={7} />));
    expect((document.getElementById('field-sale_price') as HTMLInputElement | null)?.value.replace(/\D/g, '')).toBe('42000000');
  });
});
