import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { doublerLApi } from '@/test/api-simulee';
import { rendre } from '@/test/rendu';
import type { BookingAbilities } from '@/types/booking';

import { BookingDetail } from '../BookingDetail';
import { permis } from './abilities-de-test';

/**
 * TCK-3619 (P297.03) — ce que la fiche promet d'une décision suit `customer_reach` : par SMS à un client sans compte
 * joignable, rien à celui qui ne l'est pas, et la contre-offre, que ni l'un ni l'autre ne pourrait lire, s'explique.
 */
const ecran = vi.hoisted(() => ({ telephone: false }));
vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('@/components/messages/salle/BlocDeLaSalle', () => ({ BlocDeLaSalle: () => null }));
vi.mock('@/hooks/useMatchesMedia', () => ({ useMatchesMedia: () => ecran.telephone }));
vi.mock('@/hooks/usePersonnelActif', () => ({ usePersonnelActif: () => true, useAgenceDuPersonnelActif: () => 5 }));
vi.mock('@/components/ui/toast', async (original) => ({
  ...(await original<typeof import('@/components/ui/toast')>()),
  useToast: () => ({ add: vi.fn() }),
}));

const api = doublerLApi();
api.parDefaut({ data: [], meta: { current_page: 1, last_page: 1, per_page: 20, total: 0 } });

const A_PREVENIR = "Ce client n'a pas de compte : prévenez-le vous-même.";
const SANS_CONTRE_OFFRE = "Contre-offre impossible : ce client n'a pas de compte et ne pourrait pas y répondre.";

type Joint = 'account' | 'sms' | 'none';

async function ouvrir(joint: Joint | undefined, surcharge: Record<string, unknown> = {}, gestes?: BookingAbilities) {
  const abilities = gestes ?? permis('confirm', 'reject', 'cancel', ...(joint === 'account' ? (['counter_offer'] as const) : []));
  api.sur('GET', '/api/bookings/7', {
    data: {
      id: 7, agency_id: 5, kind: 'offer', status: 'pending', source: 'staff', reference_number: 'OFF-7', total_amount: 85_000_000,
      list_price_at_booking: 95_000_000, currency: 'XOF', created_at: '2026-11-11T16:40:00Z', customer_id: 3,
      customer: { id: 3, user_id: joint === 'account' ? 40 : null, first_name: 'Ibrahima', last_name: 'Sarr', phone: '+221765402791' },
      property: { id: 9, title: 'Villa', slug: 'villa', price: 95_000_000, currency: 'XOF', contract_type: 'sale', main_photo_url: null },
      booking_payments: [], counter_offer: null, awaiting: 'agency', ...(joint ? { customer_reach: joint } : {}), abilities, ...surcharge,
    },
  });
  rendre(<BookingDetail bookingId={7} />);
  await screen.findAllByRole('button', { name: 'Refuser' });
}

async function feuille(geste: string | RegExp) {
  fireEvent.click(screen.getAllByRole('button', { name: geste })[0]!);
  return within(await screen.findByRole('dialog'));
}

describe('BookingDetail — le client sans compte (TCK-3619)', () => {
  it.each([false, true])('sans téléphone valide (téléphone : %s) : le refus ne promet rien et dit de prévenir soi-même', async (telephone) => {
    ecran.telephone = telephone;
    await ouvrir('none');
    const f = await feuille('Refuser');
    expect(f.getByText(A_PREVENIR)).toBeInTheDocument();
    expect(f.getByRole('button', { name: 'Refuser' })).toBeInTheDocument();
    expect(f.queryByRole('button', { name: /prévenir Ibrahima/ })).toBeNull();
    expect(f.getByRole('textbox', { name: 'Précision' })).toBeInTheDocument();
    expect(f.queryByText(/transmis/)).toBeNull();
    expect(screen.getByText(SANS_CONTRE_OFFRE)).toBeInTheDocument();
    ecran.telephone = false;
  });

  it('sans téléphone valide : l’acceptation et l’annulation le disent aussi', async () => {
    await ouvrir('none');
    const f = await feuille(/^Accepter/);
    expect(f.getByText(A_PREVENIR)).toBeInTheDocument();
    expect(f.queryByText(/Le client recevra/)).toBeNull();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const annulation = await feuille('Annuler la réservation');
    expect(annulation.getByText(A_PREVENIR)).toBeInTheDocument();
  });

  it('joignable par SMS : il est prévenu du motif, et l’écran dit que la précision ne part pas', async () => {
    await ouvrir('sms');
    const f = await feuille('Refuser');
    expect(f.getByRole('button', { name: 'Refuser et prévenir Ibrahima' })).toBeInTheDocument();
    expect(f.getByRole('textbox', { name: 'Précision' })).toBeInTheDocument();
    expect(f.getByText(/il reçoit le motif par SMS, pas ce message/)).toBeInTheDocument();
    expect(f.queryByText(A_PREVENIR)).toBeNull();
    expect(screen.getByText(SANS_CONTRE_OFFRE)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Contre-proposer' })).toBeNull();
  });

  it('avec un compte : la feuille et la contre-offre sont inchangées', async () => {
    await ouvrir('account');
    expect(screen.getAllByRole('button', { name: 'Contre-proposer' }).length).toBeGreaterThan(0);
    expect(screen.queryByText(SANS_CONTRE_OFFRE)).toBeNull();
    const f = await feuille('Refuser');
    expect(f.getByRole('button', { name: 'Refuser et prévenir Ibrahima' })).toBeInTheDocument();
    expect(f.getByRole('textbox', { name: 'Message à Ibrahima' })).toBeInTheDocument();
    expect(f.queryByText(A_PREVENIR)).toBeNull();
  });

  it('une candidature n’explique pas une contre-offre qui n’existe pas ; un bien supprimé ne promet pas d’avis', async () => {
    await ouvrir('none', { kind: 'application', property: null, property_deleted: true }, permis('reject', 'cancel'));
    expect(screen.queryByText(SANS_CONTRE_OFFRE)).toBeNull();
    expect(screen.getByText(/Ce bien a été supprimé/)).toHaveTextContent('prévenez-le vous-même');
    expect(screen.queryByText(/pour prévenir le client/)).toBeNull();
  });
});
