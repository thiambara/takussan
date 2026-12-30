import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';

import { FeuilleDeDecision } from '@/components/bookings/feuilles/FeuilleDeDecision';
import { doublerLApi } from '@/test/api-simulee';
import { simulerLaFenetre } from '@/test/fenetre-simulee';
import { rendre } from '@/test/rendu';

import { BookingDetail } from '../BookingDetail';
import { gestesServis } from './abilities-de-test';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('@/components/messages/salle/BlocDeLaSalle', () => ({ BlocDeLaSalle: () => null }));

/**
 * TCK-4026 (P348.02) — l'historique d'une réservation annulée dit qui l'a annulée et pourquoi ; refusée, elle s'y lit
 * « Refusée ». La feuille d'annulation dit, avant l'envoi, que le client lira le motif. Ce que le client ne doit pas
 * lire, l'API le tait : la réponse n'a alors pas de motif.
 */
const api = doublerLApi();
const MOTIF = 'Dégât des eaux.';
let rendreLaFenetre = () => {};
afterEach(() => rendreLaFenetre());

const LECTEURS = {
  personnel: { id: 3, roles: ['agent'], agency_id: 5 },
  bailleur: { id: 4, roles: ['owner'], agency_id: 5 },
  client: { id: 40, roles: ['client'], agency_id: null },
};

async function historique(lecteur: keyof typeof LECTEURS, largeur: number, reste: object): Promise<string> {
  rendreLaFenetre = simulerLaFenetre(largeur);
  const reservation = {
    id: 8, agency_id: 5, kind: 'stay', status: 'cancelled', reference_number: 'SEJ-1', total_amount: 165_000, deposit_amount: null, currency: 'XOF',
    start_date: '2026-11-12', end_date: '2026-11-15', guests: 2, created_at: '2026-11-06T16:40:00Z', cancelled_at: '2026-11-08T09:00:00Z', customer_id: 3,
    customer: { id: 3, user_id: 40, first_name: 'Awa', last_name: 'Diop' },
    property: { id: 9, title: 'Studio Yoff', slug: 'studio', price: 55_000, currency: 'XOF', contract_type: 'rent', rent_period: 'daily', location: { quarter: 'Yoff' }, main_photo_url: null },
    booking_payments: [], notes: null, cancellation_by: null, cancellation_reason: null, ...reste,
  };
  api.sur('GET', '/api/me/profiles', { data: [] });
  api.sur('GET', '/api/bookings', { data: [], meta: { total: 0, current_page: 1, last_page: 1, per_page: 20 } });
  api.sur('GET', '/api/properties/9/unavailabilities', { data: [] });
  api.sur('GET', '/api/bookings/8', { data: { ...reservation, abilities: gestesServis(reservation, lecteur) } });
  rendre(<BookingDetail bookingId={8} />, { compte: { utilisateur: LECTEURS[lecteur] } });
  const titres = await screen.findAllByText(/^(Annulée|Refusée)/);
  const lignes = titres.map((t) => t.closest('li')).filter((l): l is HTMLLIElement => l !== null);
  expect(lignes).toHaveLength(1);
  return within(lignes[0]).getAllByRole('paragraph')[0].textContent ?? '';
}

describe.each([390, 1280])('L’historique dit qui a annulé et pourquoi (TCK-4026) — %s px', (largeur) => {
  it.each([
    ['personnel', { cancellation_by: 'agent', cancellation_reason: MOTIF }, `Annulée par l’agence — « ${MOTIF} »`],
    ['bailleur', { cancellation_by: 'agent', cancellation_reason: MOTIF }, `Annulée par l’agence — « ${MOTIF} »`],
    ['personnel', { cancellation_by: 'customer', cancellation_reason: MOTIF }, `Annulée par le client — « ${MOTIF} »`],
    ['client', { cancellation_by: 'owner', cancellation_reason: MOTIF }, `Annulée par le bailleur — « ${MOTIF} »`],
    ['client', { cancellation_by: 'agent' }, 'Annulée par l’agence'],
    ['client', { cancellation_by: 'customer', cancellation_reason: MOTIF }, `Annulée par vous — « ${MOTIF} »`],
    ['personnel', { cancellation_reason: null }, 'Annulée'],
    ['personnel', { status: 'rejected', cancellation_reason: MOTIF }, `Refusée — « ${MOTIF} »`],
    ['client', { status: 'rejected' }, 'Refusée'],
  ] as const)('%s, %j', async (lecteur, reste, attendu) => {
    expect(await historique(lecteur, largeur, reste)).toBe(attendu);
  });
});

describe('La feuille d’annulation dit que le client lira le motif (TCK-4026)', () => {
  it.each([
    ['account', 'Le client lira ce motif, dans son avis et sur sa réservation.'],
    ['sms', 'Ce client n’a pas de compte : il lira ce motif sur sa réservation s’il en ouvre un.'],
    ['none', 'Ce client n’a pas de compte : il lira ce motif sur sa réservation s’il en ouvre un.'],
  ] as const)('client joint par %s', (joint, phrase) => {
    rendre(<FeuilleDeDecision action="cancel" nature="stay" prenom="Awa" joint={joint} pending={false} onOpenChange={() => {}} onSubmit={vi.fn()} />);
    expect(screen.getByText(phrase)).toBeInTheDocument();
  });

  it.each([['cancel', undefined], ['reject', 'account']] as const)('le client qui annule lui-même, et un refus, n’en disent rien (%s)', (action, joint) => {
    rendre(<FeuilleDeDecision action={action} nature="stay" prenom="Awa" joint={joint} pending={false} onOpenChange={() => {}} onSubmit={vi.fn()} />);
    expect(screen.queryByText(/lira ce motif/)).toBeNull();
  });
});
