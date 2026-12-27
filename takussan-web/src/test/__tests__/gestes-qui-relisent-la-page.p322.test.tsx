/**
 * P322.04 et P322.07 — les gestes qui changent ce qu'une AUTRE page, rendue au serveur, montre : Next la garde en mémoire
 * et la rend au retour sans regarder son âge (« 1 réservation à traiter », « 1 intervention en cours », l'ancien solde
 * du bailleur). Chacun, RÉUSSI, périme ces pages par `router.refresh()` ; refusé, il ne relit rien.
 *
 * Un RECENSEMENT : un geste neuf de ce genre s'ajoute à la table. Le composant et l'écriture sont les vrais, l'API seule
 * est simulée. Ceux du bail, de la visite et des pièces ont leurs fichiers (`LeaseDetail.*`, `VisitDetail.relecture.p322`,
 * `mes-visites.tck-2587`, `vos-pieces.tck-2614`).
 */
import type { ReactNode } from 'react';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RefuserUnReversement } from '@/components/admin/finances/argent/ReversementsAApprouver';
import { BookingDetail } from '@/components/bookings/BookingDetail';
import { SuppressionDuDocument } from '@/components/documents/fiche/SuppressionDuDocument';
import { MaintenanceCompleteForm } from '@/components/maintenance/MaintenanceCompleteForm';
import { MaintenanceDetail } from '@/components/maintenance/MaintenanceDetail';
import { PayoutDetailDialog } from '@/components/payments/PayoutDetailDialog';
import { ToastProvider } from '@/components/ui/toast';
import type { Payout } from '@/types/invoice';

import { doublerLApi } from '../api-simulee';
import { moduleNavigation } from '../navigation-url';
import { rendre } from '../rendu';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('@/components/messages/salle/BlocDeLaSalle', () => ({ BlocDeLaSalle: () => null }));

const routeur = moduleNavigation.useRouter();
const relire = vi.mocked(routeur.refresh);

const api = doublerLApi();
api.parDefaut({ data: [], meta: { current_page: 1, last_page: 1, per_page: 20, total: 0 } });

const RESERVATION = {
  id: 1, agency_id: 5, status: 'pending', kind: null, reference_number: 'BK-1', currency: 'XOF', total_amount: 100000,
  property: { id: 2, title: 'Villa', slug: 'villa' }, customer: { user_id: 999, first_name: 'Awa', last_name: 'Diop' },
  customer_reach: 'account', booking_payments: [], notes: null, abilities: { confirm: true, reject: true, cancel: true },
};
const INTERVENTION = {
  id: 8, property_id: 44, title: 'Fuite sous évier', description: 'x', category: 'plumbing', priority: 'high', status: 'open',
  created_at: '2026-05-06T08:00:00Z', abilities: { transitions: ['acknowledged', 'cancelled'] },
};
const REVERSEMENT = {
  id: 7, reference_number: 'PO-7', landlord_id: 42, agency_id: 3, status: 'pending', gross_amount: 100000, commission_amount: 10000,
  net_amount: 90000, currency: 'XOF', payment_method: 'check', payee_role: 'landlord', created_at: '2026-10-01T00:00:00Z',
  abilities: { approve: false, pay: true, cancel: true, mark_failed: false },
};
api.sur('GET', '/api/bookings/1', { data: RESERVATION });
api.sur('GET', '/api/maintenance-requests/8', { data: INTERVENTION });
api.sur('GET', '/api/payouts/7', { data: REVERSEMENT });

const bouton = (nom: string | RegExp) => screen.findByRole('button', { name: nom });
const dansLeDialogue = async () => within(await screen.findByRole('dialog'));

async function decider(u: UserEvent, geste: string, motif?: string) {
  await u.click((await screen.findAllByRole('button', { name: geste }))[0]!);
  const d = await dansLeDialogue();
  if (motif) await u.type(d.getByRole('textbox'), motif);
  await u.click(d.getByRole('button', { name: new RegExp(`^${geste}`) }));
}

interface Geste {
  readonly nom: string;
  readonly ui: ReactNode;
  readonly methode: 'POST' | 'PUT' | 'DELETE';
  readonly chemin: string;
  readonly faire: (u: UserEvent) => Promise<void>;
}

const GESTES: readonly Geste[] = [
  { nom: 'accepter une réservation', ui: <BookingDetail bookingId={1} />, methode: 'POST', chemin: '/api/bookings/1/confirm', faire: (u) => decider(u, 'Accepter') },
  { nom: 'refuser une réservation', ui: <BookingDetail bookingId={1} />, methode: 'POST', chemin: '/api/bookings/1/reject', faire: (u) => decider(u, 'Refuser', 'Dates prises') },
  { nom: 'annuler une réservation', ui: <BookingDetail bookingId={1} />, methode: 'POST', chemin: '/api/bookings/1/cancel', faire: (u) => decider(u, 'Annuler la réservation', 'Indisponible') },
  { nom: 'faire avancer une intervention', ui: <MaintenanceDetail id={8} />, methode: 'PUT', chemin: '/api/maintenance-requests/8/status', faire: async (u) => u.click(await bouton('Prise en compte')) },
  {
    nom: 'annuler une intervention', ui: <MaintenanceDetail id={8} />, methode: 'PUT', chemin: '/api/maintenance-requests/8/status',
    faire: async (u) => {
      await u.click(await bouton('Annulée'));
      const d = await dansLeDialogue();
      await u.type(d.getByRole('textbox'), 'Doublon');
      await u.click(d.getByRole('button', { name: 'Annuler la demande' }));
    },
  },
  { nom: 'terminer une intervention', ui: <MaintenanceCompleteForm id={8} onClose={() => undefined} />, methode: 'POST', chemin: '/api/maintenance-requests/8/complete', faire: async (u) => u.click(await bouton('Marquer terminé')) },
  {
    nom: 'verser un reversement', ui: <PayoutDetailDialog payoutId={7} onClose={() => undefined} />, methode: 'POST', chemin: '/api/payouts/7/mark-processed',
    faire: async (u) => {
      await u.type(await screen.findByLabelText('Référence de la transaction'), 'CHQ-12');
      await u.click(await bouton('Marquer effectué'));
    },
  },
  {
    nom: 'annuler un reversement, depuis sa fiche', ui: <PayoutDetailDialog payoutId={7} onClose={() => undefined} />, methode: 'POST', chemin: '/api/payouts/7/cancel',
    faire: async (u) => {
      await u.click(await bouton('Annuler'));
      await u.type(await screen.findByLabelText('Motif (gardé au journal)'), 'Montant à revoir');
      await u.click(await bouton('Annuler le reversement'));
    },
  },
  {
    nom: 'refuser un reversement, depuis la file', ui: <RefuserUnReversement p={REVERSEMENT as unknown as Payout} onFermer={() => undefined} />, methode: 'POST', chemin: '/api/payouts/7/cancel',
    faire: async (u) => {
      await u.type(await screen.findByRole('textbox'), 'Montant à revoir');
      await u.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^Refuser/ }));
    },
  },
  {
    nom: 'supprimer un document', ui: <SuppressionDuDocument document={{ id: 7, name: 'Bail.pdf' }} open onOpenChange={() => undefined} />, methode: 'DELETE', chemin: '/api/documents/7',
    faire: async (u) => u.click(await bouton('Supprimer')),
  },
];

const monter = (ui: ReactNode) => rendre(<ToastProvider>{ui}</ToastProvider>, { compte: { utilisateur: { id: 3, roles: ['agency_admin'], agency_id: 5 } } });
const ecritures = () => api.appels().filter((a) => a.methode !== 'GET').map((a) => `${a.methode} ${a.chemin}`);

beforeEach(() => {
  relire.mockClear();
  vi.mocked(routeur.push).mockClear?.();
});

describe('un geste réussi périme les pages gardées (P322.04, P322.07)', () => {
  it.each(GESTES)('$nom', async ({ ui, methode, chemin, faire }) => {
    api.sur(methode, chemin, { data: {} });
    monter(ui);
    await faire(userEvent.setup());

    await waitFor(() => expect(relire).toHaveBeenCalledTimes(1));
    expect(ecritures()).toEqual([`${methode} ${chemin}`]);
  });

  it.each(GESTES)('$nom : refusé, rien ne se relit', async ({ ui, methode, chemin, faire }) => {
    api.refuser(methode, chemin, 422, { message: 'Ce geste n’est plus possible.' });
    monter(ui);
    await faire(userEvent.setup());

    await waitFor(() => expect(ecritures()).toEqual([`${methode} ${chemin}`]));
    await api.auRepos();
    expect(relire).not.toHaveBeenCalled();
  });
});
