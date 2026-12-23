/**
 * P262.02, P262.03 (TCK-3160) — une fiche déjà lue reste à l'écran quand sa relecture tombe en panne : la saisie
 * en cours et les photos en attente vivent dans l'arbre qu'elle porte. Un refus (403) ou une absence (404) la
 * remplace. La règle s'écrit une fois, dans `erreurRemplaceLEcran` (`lib/nature-de-l-erreur.ts`).
 *
 * Vrais composants, vraies requêtes, réseau simulé.
 */
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { BookingDetail } from '@/components/bookings/BookingDetail';
import { InventoryDetail } from '@/components/inventory/InventoryDetail';
import { VerificationDeLAgence } from '@/components/kyc/VerificationDeLAgence';
import { CreateLeaseForm } from '@/components/leases/CreateLeaseForm';
import { LeaseDetail } from '@/components/leases/LeaseDetail';
import { FicheDIntervention } from '@/components/maintenance/fiche/FicheDIntervention';
import { MaintenanceDetail } from '@/components/maintenance/MaintenanceDetail';
import { ToastProvider } from '@/components/ui/toast';
import { VisitDetail } from '@/components/visits/VisitDetail';
import { ApiError } from '@/lib/api';
import { doublerLApi } from '@/test/api-simulee';
import { navigationDeTest } from '@/test/navigation-url';
import { rendre } from '@/test/rendu';

vi.mock('next/navigation', async () => (await import('@/test/navigation-url')).moduleNavigation);
vi.mock('@/lib/reduire-photo', () => ({ reduirePhotosSousPlafond: async (f: File[]) => f }));

const api = doublerLApi();

/** Sert `chemin` ; `fiche.statut` décide de la prochaine réponse. */
function servirLaFiche(chemin: string, donnee: object) {
  const fiche = { statut: 200 };
  api.parDefaut({ data: [], meta: { current_page: 1, last_page: 1, per_page: 15, total: 0 } });
  api.sur('GET', chemin, () => {
    if (fiche.statut !== 200) throw new ApiError(fiche.statut, { message: 'Erreur' });
    return { data: donnee };
  });
  return fiche;
}

function ouvrir(ui: ReactElement) {
  const { client, container } = rendre(<ToastProvider>{ui}</ToastProvider>);
  return {
    container,
    // `auRepos` après la relecture : React Query prévient ses observateurs au tour suivant, et une assertion posée
    // avant lirait l'écran d'avant l'échec.
    relire: () =>
      act(async () => {
        await client.refetchQueries({ type: 'active' });
        await api.auRepos();
      }),
  };
}

beforeEach(() => {
  navigationDeTest.reinitialiser();
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:apercu'), revokeObjectURL: vi.fn() }));
});

const ETAT_DES_LIEUX = {
  id: 7, lease_id: 208, property_id: 2, type: 'move_in', conducted_by: 1, tenant_id: 4, conducted_at: '2026-11-13T09:00:00Z',
  status: 'draft', general_condition: 'good', notes: null, tenant_signed: false, owner_signed: false, created_at: '2026-11-13T09:00:00Z',
  rooms: [{ name: 'Séjour', condition: 'good', notes: null, completed: false, elements: [{ label: 'Murs', state: null, notes: null }] }],
  room_photos: [], can_sign_as: [], sign_on_behalf_of: null, abilities: { update: true, edit: true, submit: true },
};

describe('l’état des lieux de terrain (P262.02)', () => {
  const CHEMIN = '/api/inventories/7';
  const use = () => within(screen.getByRole('radiogroup', { name: 'État : Murs' })).getByRole('radio', { name: 'Usé' });

  it.each([503, 429])('une relecture en %i garde la pièce en cours de saisie', async (statut) => {
    const fiche = servirLaFiche(CHEMIN, ETAT_DES_LIEUX);
    const { relire } = ouvrir(<InventoryDetail id={7} />);
    await screen.findByRole('radiogroup', { name: 'État : Murs' });
    await userEvent.click(use());

    fiche.statut = statut;
    await relire();
    expect(use()).toHaveAttribute('aria-checked', 'true');
  });

  it('la première photo part, sa relecture et la seconde tombent : la seconde attend toujours le réseau', async () => {
    const fiche = servirLaFiche(CHEMIN, ETAT_DES_LIEUX);
    let envois = 0;
    api.sur('POST', `${CHEMIN}/room-photos`, () => {
      envois += 1;
      fiche.statut = 503;
      if (envois > 1) throw new ApiError(503, { message: 'Erreur' });
      return { data: {} };
    });
    const { container } = ouvrir(<InventoryDetail id={7} />);
    await screen.findByRole('radiogroup', { name: 'État : Murs' });
    api.oublierLesAppels();
    const photo = (n: number) => new File([`p${n}`], `p${n}.jpg`, { type: 'image/jpeg' });
    await userEvent.upload(container.querySelector<HTMLInputElement>('input[data-slot="entree-galerie"]')!, [photo(1), photo(2)]);

    await waitFor(() => expect(envois).toBe(3));
    await act(() => api.auRepos());
    expect(api.appels(CHEMIN).length).toBeGreaterThan(0);
    expect(screen.getAllByAltText('Photo en attente d’envoi').length).toBeGreaterThan(0);
  });

  it('une relecture refusée (403) remplace le parcours', async () => {
    const fiche = servirLaFiche(CHEMIN, ETAT_DES_LIEUX);
    const { relire } = ouvrir(<InventoryDetail id={7} />);
    await screen.findByRole('radiogroup', { name: 'État : Murs' });
    fiche.statut = 403;
    await relire();
    expect(screen.queryByRole('radiogroup', { name: 'État : Murs' })).toBeNull();
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });
});

const VISITE = {
  id: 228, property_id: 40, agent_id: 1, customer_id: 37, status: 'completed', type: 'in_person', scheduled_at: '2026-11-07T10:00:00+00:00',
  completed_at: '2026-11-07T10:35:00+00:00', property: { id: 40, title: 'Studio · Yoff', slug: 'studio-yoff' },
  customer: { id: 37, user_id: null, first_name: 'Mouhamed', last_name: 'Diop', email: null, phone: '+221771234567' },
  visitor_display: { name: 'Mouhamed Diop', phone: '+221771234567', kind: 'customer', visits_on_property: 1 }, report: null, abilities: { manage: true },
};

describe('la visite (P262.03)', () => {
  it.each([503, 429])('une relecture en %i garde la note en cours de saisie', async (statut) => {
    const fiche = servirLaFiche('/api/property-visits/228', VISITE);
    const { relire } = ouvrir(<VisitDetail id={228} />);
    await userEvent.type(await screen.findByLabelText('Une note'), 'Le loyer lui convient');

    fiche.statut = statut;
    await relire();
    expect(screen.getByLabelText('Une note')).toHaveValue('Le loyer lui convient');
    expect(screen.queryByText('Impossible de charger cette visite.')).toBeNull();
  });
});

const RESERVATION = {
  id: 7, agency_id: 1, kind: 'offer', status: 'pending', reference_number: 'OFF-0007', total_amount: 85_000_000, currency: 'XOF',
  created_at: '2026-11-11T16:40:00Z', customer_id: 3, customer: { id: 3, user_id: 40, first_name: 'Ibrahima', last_name: 'Sarr' },
  property: { id: 9, title: 'Villa', slug: 'villa', price: 95_000_000, currency: 'XOF', contract_type: 'sale' }, booking_payments: [], abilities: {},
};
const BAIL = {
  id: 5, agency_id: 1, reference_number: 'BL-0005', status: 'active', start_date: '2026-01-01', end_date: '2026-12-31', monthly_rent: '150000.00',
  deposit_amount: '150000.00', currency: 'XOF', property: { id: 2, title: 'F3 Grand Yoff' }, tenant: { id: 4, first_name: 'Yacine', last_name: 'Ndiaye' }, abilities: {},
};
const INTERVENTION = {
  id: 8, property_id: 78, title: 'Fuite sous l’évier', description: 'Eau au sol', category: 'plumbing', priority: 'normal', status: 'open',
  created_at: '2026-09-14T20:56:29Z', property: { id: 78, title: 'Immeuble Mermoz', slug: null }, requester: { id: 10, name: 'Astou Seck' }, assignee: null,
  file: 'a_dispatcher', waiting_on: 'agency', waiting_since: '2026-09-14T20:56:29Z',
  abilities: { can_manage_quotes: false, can_request_quote: false, can_decide_quote: false, can_view_quote_pdf: false, can_submit_quote: false, can_accept: false, can_decline: false, can_assign: false, can_complete: false, can_upload_before_photos: false, can_confirm_resolution: false, can_contest_resolution: false, transitions: [] },
};
const DOSSIER = { id: 1, subject_type: 'App\\Models\\Agency', subject_id: 1, status: 'pending', submitted_at: null, reviewed_at: null, rejection_reason: null, metadata: {}, documents: [], expires_at: null };

describe('les autres fiches (P262.03)', () => {
  const FICHES: readonly (readonly [string, string, object, ReactElement, string | RegExp])[] = [
    ['la réservation', '/api/bookings/7', RESERVATION, <BookingDetail key="r" bookingId={7} />, /Ibrahima/],
    ['le bail', '/api/leases/5', BAIL, <LeaseDetail key="b" leaseId={5} />, /BL-0005/],
    ['l’intervention, pour l’agence', '/api/maintenance-requests/8', INTERVENTION, <FicheDIntervention key="i" id={8} />, /Fuite sous l’évier/],
    ['l’intervention, pour les autres rôles', '/api/maintenance-requests/8', INTERVENTION, <MaintenanceDetail key="m" id={8} />, /Fuite sous l’évier/],
    ['la vérification de l’agence', '/api/agencies/1/kyc', DOSSIER, <VerificationDeLAgence key="v" agencyId={1} />, /NINEA/],
  ];

  it.each(FICHES)('%s : la panne garde la fiche, le refus la remplace', async (_nom, chemin, donnee, ui, repere) => {
    const fiche = servirLaFiche(chemin, donnee);
    const { relire } = ouvrir(ui);
    expect((await screen.findAllByText(repere)).length).toBeGreaterThan(0);

    fiche.statut = 503;
    await relire();
    expect(screen.queryAllByText(repere).length).toBeGreaterThan(0);

    fiche.statut = 403;
    await relire();
    expect(screen.queryAllByText(repere)).toHaveLength(0);
    expect(screen.getAllByRole('alert').length).toBeGreaterThan(0);
  });

  it.each(FICHES)('%s : un premier chargement en panne garde son écran d’erreur et sa reprise', async (_nom, chemin, donnee, ui) => {
    servirLaFiche(chemin, donnee).statut = 503;
    ouvrir(ui);
    expect(await screen.findByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
  });
});

describe('la visite et la réservation qui ne s’ouvrent pas (P262.09, TCK-3168)', () => {
  const REPRISE = { name: 'Réessayer' };

  it.each([
    ['la visite', 503, '/api/property-visits/228', 'Impossible de charger cette visite.', true, <VisitDetail key="v" id={228} />],
    ['la visite', 404, '/api/property-visits/228', 'Ce contenu est introuvable.', false, <VisitDetail key="v" id={228} />],
    ['la visite', 403, '/api/property-visits/228', "Cette visite relève d'une autre agence : vous n'y avez pas accès.", false, <VisitDetail key="v" id={228} />],
    ['la réservation', 503, '/api/bookings/7', "La réservation n'a pas pu être chargée.", true, <BookingDetail key="r" bookingId={7} />],
    ['la réservation', 404, '/api/bookings/7', 'Réservation introuvable.', false, <BookingDetail key="r" bookingId={7} />],
    ['la réservation', 403, '/api/bookings/7', "Cette réservation relève d'une autre agence : vous n'y avez pas accès.", false, <BookingDetail key="r" bookingId={7} />],
  ] as const)('%s en %i', async (_nom, statut, chemin, texte, reprise, ui) => {
    servirLaFiche(chemin, {}).statut = statut;
    ouvrir(ui);
    expect(await screen.findByText(texte)).toBeInTheDocument();
    expect(screen.queryAllByRole('button', REPRISE)).toHaveLength(reprise ? 1 : 0);
  });
});

describe('le bail tiré d’une réservation (P262.09, TCK-3168)', () => {
  const CHEMIN = '/api/bookings/7';
  const CANDIDATURE = {
    ...RESERVATION, kind: 'application', status: 'confirmed', property_id: 9, start_date: '2099-01-01', end_date: '2099-12-31',
    property: { ...RESERVATION.property, price: 250_000, contract_type: 'rent' },
  };
  const clauses = () => screen.findByLabelText('Conditions particulières');
  /** Aucun défaut servi pour le bien, aucun brouillon : seule la réservation est jugée ici. */
  const servir = () => {
    const fiche = servirLaFiche(CHEMIN, CANDIDATURE);
    api.refuser('GET', '/api/leases/defaults', 404, {});
    api.refuser('GET', /^\/api\/me\/wizard-drafts/, 404, {});
    return fiche;
  };

  it.each([503, 429, 403, 404])('une relecture en %i garde la réservation et la saisie', async (statut) => {
    const fiche = servir();
    const { relire } = ouvrir(<CreateLeaseForm bookingId={7} />);
    await userEvent.type(await clauses(), 'Pas de travaux');

    fiche.statut = statut;
    await relire();
    expect(await clauses()).toHaveValue('Pas de travaux');
    expect(screen.getByText(/OFF-0007/)).toBeInTheDocument();
  });

  it('un premier chargement en panne se réessaie, et le formulaire s’ouvre', async () => {
    const fiche = servir();
    fiche.statut = 503;
    ouvrir(<CreateLeaseForm bookingId={7} />);
    const reprise = await screen.findByRole('button', { name: 'Réessayer' });
    expect(screen.getByText("La réservation n'a pas pu être chargée.")).toBeInTheDocument();

    fiche.statut = 200;
    await userEvent.click(reprise);
    expect(await clauses()).toBeInTheDocument();
  });

  it('un premier chargement en 404 dit l’absence, sans reprise', async () => {
    servir().statut = 404;
    ouvrir(<CreateLeaseForm bookingId={7} />);
    expect(await screen.findByText('Ce contenu est introuvable.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Réessayer' })).toBeNull();
  });
});
