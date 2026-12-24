/**
 * P262.02, P262.03 (TCK-3160) — une fiche déjà lue reste à l'écran quand sa relecture tombe en panne : la saisie
 * en cours et les photos en attente vivent dans l'arbre qu'elle porte. Un refus (403) ou une absence (404) la
 * remplace. La règle s'écrit une fois, dans `erreurRemplaceLEcran` (`lib/nature-de-l-erreur.ts`).
 *
 * Angle 284 (TCK-3370) — les écrans qui portent un formulaire suivent la même règle : signalement, dépôt de document,
 * fiche publique, préférences, avis ; puis rôle de l'agence et garant d'un bail (P284.11, TCK-3504).
 *
 * Vrais composants, vraies requêtes, réseau simulé.
 */
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AgencyRolesConsole } from '@/components/admin/roles/AgencyRolesConsole';
import { BookingDetail } from '@/components/bookings/BookingDetail';
import { DocumentsDeLAgence } from '@/components/documents/agence/DocumentsDeLAgence';
import { CoffreDeDocuments } from '@/components/documents/coffre/CoffreDeDocuments';
import { InventoryDetail } from '@/components/inventory/InventoryDetail';
import { VerificationDeLAgence } from '@/components/kyc/VerificationDeLAgence';
import { CreateLeaseForm } from '@/components/leases/CreateLeaseForm';
import { FeuilleDesGarants } from '@/components/leases/fiche/FeuilleDesGarants';
import { LeaseDetail } from '@/components/leases/LeaseDetail';
import { MesDemandesDuLocataire } from '@/components/maintenance/acteurs/MesDemandesDuLocataire';
import { SignalementDuLocataire } from '@/components/maintenance/acteurs/SignalementDuLocataire';
import { FicheDIntervention } from '@/components/maintenance/fiche/FicheDIntervention';
import { MaintenanceDetail } from '@/components/maintenance/MaintenanceDetail';
import { MaintenanceNewLauncher } from '@/components/maintenance/MaintenanceNewLauncher';
import { ProfileAgentDirectorySection } from '@/components/profile/ProfileAgentDirectorySection';
import { ProfileCustomerSection } from '@/components/profile/ProfileCustomerSection';
import { ProfileReviewsList } from '@/components/profile/ProfileReviewsList';
import { ToastProvider } from '@/components/ui/toast';
import { MesVisites } from '@/components/visits/client/MesVisites';
import { VisitDetail } from '@/components/visits/VisitDetail';
import { ApiError } from '@/lib/api';
import { doublerLApi } from '@/test/api-simulee';
import { navigationDeTest } from '@/test/navigation-url';
import { rendre } from '@/test/rendu';
import type { User } from '@/types/user';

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

/** Angle 284 : l'écran porte un formulaire, et la lecture dont il dépend se relit pendant qu'on le remplit. */
describe('les écrans où une saisie est en cours (P284.03, P284.05, P284.07, P284.08, P284.11)', () => {
  const HIER = new Date(Date.now() - 86_400_000).toISOString();
  const IL_Y_A_3H = new Date(Date.now() - 3 * 3_600_000).toISOString();
  const page = { current_page: 1, last_page: 1, per_page: 15, total: 1 };
  const fichier = (nom: string, type: string) => new File(['x'], nom, { type });
  const entree = (slot: string) => document.querySelector<HTMLInputElement>(slot)!;

  const BAUX = [{ id: 5, status: 'active', property: { id: 44, title: 'Garage à Ouest Foire', slug: null } }];
  const TERMINEE = {
    id: 7, property_id: 44, lease_id: 5, title: 'Chasse d’eau', category: 'plumbing', priority: 'normal', status: 'completed', created_at: HIER, completed_at: HIER,
    assigned_to: 12, assignee: { id: 12, name: 'Astou Sy' }, property: { id: 44, title: 'Garage', slug: null }, abilities: { can_confirm_resolution: true, can_contest_resolution: true },
  };
  const COFFRE_DE_L_AGENCE = {
    agency: { id: 1 }, totals: { documents: 0, expiring_soon: 0, unverified: 0, next_expiry_date: null }, properties: [],
    agency_folder: { key: 'agency_pieces', kind: 'uploaded', target: { type: 'agency', id: 1 }, documents: 0, expiring_soon: 0, unverified: 0, next_expiry_date: null },
  };
  const COFFRE = {
    folders: [{ key: 'pieces', kind: 'pieces', target: { type: 'user', id: 1 }, name: null, year: null, read_only: false, entries: [] }],
    counts: { expiring_soon: 0, unverified: 0 }, attachable_targets: [{ type: 'user', id: 1, folder: 'pieces', name: null }],
  };
  const PROFILS = [{ id: 'agent:7', type: 'agent', numeric_id: 7, agency_id: 1, status: 'active', created_at: null, languages: ['fr'], neighborhood_ids: [], neighborhoods: [] }];
  const CLIENTE = { id: 1, first_name: 'Aïssa', email: 'aissa@example.test', email_verified_at: HIER, roles: ['customer'] } as unknown as User;
  const AVIS_A_LAISSER = [{ type: 'property', subject: { id: 7, title: 'Villa Ngor', slug: null }, context: { type: 'visit', id: 1 } }];
  const VISITE_A_NOTER = {
    id: 901, property_id: 51, status: 'completed', type: 'in_person', scheduled_at: IL_Y_A_3H, completed_at: IL_Y_A_3H, duration_minutes: 30, agent_id: 3,
    agent: { id: 3, first_name: 'Sokhna', last_name: 'Sène' }, rating: null, property: { id: 51, title: 'Appartement neuf', slug: 'appartement-neuf', cover_url: null },
  };

  const ROLE = { id: 3, agency_id: 1, name: 'Comptable', base_profile_type: 'agent', description: null, is_system: false, is_clonable: true, capabilities: [], profiles_count: 0 };
  const GARANT = {
    id: 2, first_name: 'Modou', last_name: 'Seck', full_name: 'Modou Seck', phone: '+221770000002', email: 'modou@exemple.sn', id_type: 'id_card',
    id_number_masked: '•••• 0123', occupation: 'Comptable', employer: null, monthly_income_masked: '••••', relationship_to_tenant: 'Oncle', notes: null, created_at: HIER, updated_at: HIER,
  };

  interface Ecran {
    readonly chemin: string;
    readonly donnee: object;
    readonly ui: ReactElement;
    /** Ce que l'écran lit d'autre, ou la seule des lectures de `chemin` qui échoue. */
    readonly servir?: (fiche: { statut: number }) => void;
    readonly saisir: () => Promise<void>;
    readonly gardee: () => void;
  }

  const ECRANS: Readonly<Record<string, Ecran>> = {
    'le signalement du locataire': {
      chemin: '/api/leases',
      donnee: BAUX,
      ui: <SignalementDuLocataire />,
      saisir: async () => {
        await userEvent.type(await screen.findByLabelText(/En deux mots/), 'fuite');
        await userEvent.upload(entree('[data-slot="photo-galerie"]'), fichier('p.jpg', 'image/jpeg'));
      },
      gardee: () => {
        expect(screen.getByLabelText(/En deux mots/)).toHaveValue('fuite');
        expect(screen.getByRole('button', { name: 'Retirer la photo 1' })).toBeInTheDocument();
      },
    },
    'la demande d’intervention du personnel': {
      chemin: '/api/leases',
      donnee: BAUX,
      ui: <MaintenanceNewLauncher />,
      saisir: async () => userEvent.type(await screen.findByLabelText(/^Description/), 'fuite sous l’évier'),
      gardee: () => expect(screen.getByLabelText(/^Description/)).toHaveValue('fuite sous l’évier'),
    },
    'la contestation d’une réparation': {
      chemin: '/api/maintenance-requests',
      donnee: [TERMINEE],
      servir: () => api.sur('GET', '/api/maintenance-requests/7', { data: TERMINEE }),
      ui: <MesDemandesDuLocataire />,
      saisir: async () => {
        await userEvent.click(await screen.findByRole('button', { name: 'Le problème persiste' }));
        await userEvent.type(screen.getByLabelText("Qu'est-ce qui ne va pas ?"), 'ça coule encore');
        await userEvent.upload(entree('[data-slot="photos-persiste"]'), fichier('p.jpg', 'image/jpeg'));
      },
      gardee: () => {
        expect(screen.getByLabelText("Qu'est-ce qui ne va pas ?")).toHaveValue('ça coule encore');
        expect(screen.queryByText('Photos (facultatif)')).toBeNull();
      },
    },
    'le dépôt d’un document par le personnel': {
      chemin: '/api/agency/document-vault',
      donnee: COFFRE_DE_L_AGENCE,
      ui: <DocumentsDeLAgence />,
      saisir: async () => {
        await userEvent.click((await screen.findAllByRole('button', { name: 'Ajouter un document' }))[0]!);
        await userEvent.type(await screen.findByLabelText(/^Nom du document/), 'Bail signé');
        await userEvent.upload(entree('#document-upload-input'), fichier('bail.pdf', 'application/pdf'));
      },
      gardee: () => {
        expect(screen.getByLabelText(/^Nom du document/)).toHaveValue('Bail signé');
        expect(screen.getByText('bail.pdf')).toBeInTheDocument();
      },
    },
    'l’ajout au coffre du locataire': {
      chemin: '/api/me/document-vault',
      donnee: COFFRE,
      ui: <CoffreDeDocuments />,
      saisir: async () => {
        await userEvent.click((await screen.findAllByRole('button', { name: 'Ajouter ma première pièce' }))[0]!);
        await screen.findByText('Choisir un fichier');
        await userEvent.upload(entree('input[type="file"]:not([capture])'), fichier('Attestation.pdf', 'application/pdf'));
        await userEvent.type(await screen.findByLabelText('Nom'), ' 2026');
      },
      // Le nom vient du fichier choisi : le fichier et la saisie sont là tous les deux.
      gardee: () => expect(screen.getByLabelText('Nom')).toHaveValue('Attestation 2026'),
    },
    'la fiche publique de l’agent': {
      chemin: '/api/me/profiles',
      donnee: PROFILS,
      ui: <ProfileAgentDirectorySection />,
      saisir: async () => userEvent.click(await screen.findByRole('checkbox', { name: 'Wolof' })),
      gardee: () => expect(screen.getByRole('checkbox', { name: 'Wolof' })).toBeChecked(),
    },
    'les préférences de recherche du client': {
      chemin: '/api/saved-searches',
      donnee: [],
      ui: <ProfileCustomerSection user={CLIENTE} />,
      saisir: async () => userEvent.type(await screen.findByTestId('pref-cities'), 'Thiès'),
      gardee: () => expect(screen.getByTestId('pref-cities')).toHaveValue('Thiès'),
    },
    'l’avis sur une visite': {
      chemin: '/api/property-visits',
      donnee: [],
      // Cinq lectures sur le même chemin : une seule tombe, celle des visites closes à venir.
      servir: (fiche) =>
        api.sur('GET', '/api/property-visits', ({ requete }) => {
          const statut = requete.get('filter[status]');
          if (statut === 'completed,cancelled,no_show' && fiche.statut !== 200) throw new ApiError(fiche.statut, { message: 'Erreur' });
          return statut === 'completed' ? { data: [VISITE_A_NOTER], meta: page } : { data: [], meta: { ...page, total: 0 } };
        }),
      ui: <MesVisites titre="Mes visites" />,
      saisir: async () => userEvent.type(await screen.findByLabelText('Un mot pour l’agence (facultatif)'), 'Très bien'),
      gardee: () => expect(screen.getByLabelText('Un mot pour l’agence (facultatif)')).toHaveValue('Très bien'),
    },
    'l’avis à laisser': {
      chemin: '/api/me/review-opportunities',
      donnee: AVIS_A_LAISSER,
      ui: <ProfileReviewsList roles={['customer']} />,
      saisir: async () => userEvent.type(await screen.findByLabelText(/Votre commentaire/), 'Très bien'),
      gardee: () => expect(screen.getByLabelText(/Votre commentaire/)).toHaveValue('Très bien'),
    },
    'le rôle de l’agence': {
      chemin: '/api/agencies/1/roles',
      donnee: [ROLE],
      servir: () => {
        api.sur('GET', '/api/me/capabilities', { data: { agency_id: 1, capabilities: ['roles.edit_custom'] } });
        api.sur('GET', '/api/capabilities', { data: { domains: [], total: 0, platform_reserved: [] } });
      },
      ui: <AgencyRolesConsole agencyId={1} />,
      saisir: async () => {
        await waitFor(() => expect(screen.getByLabelText('Nom du rôle')).toBeEnabled());
        await userEvent.type(screen.getByLabelText('Nom du rôle'), ' chef');
      },
      gardee: () => expect(screen.getByLabelText('Nom du rôle')).toHaveValue('Comptable chef'),
    },
    'le garant d’un bail': {
      chemin: '/api/guarantors/2',
      donnee: GARANT,
      ui: (
        <FeuilleDesGarants
          leaseId={5}
          garants={[{ id: 2, first_name: 'Modou', last_name: 'Seck', phone: '+221770000002', email: 'modou@exemple.sn', role: null, can_edit: true }]}
          peutGerer
          ouverte
          onFermer={() => {}}
        />
      ),
      saisir: async () => {
        await userEvent.click(await screen.findByRole('button', { name: 'Modifier Modou Seck' }));
        await userEvent.type(await screen.findByLabelText(/^Prénom/), 'X');
      },
      gardee: () => expect(screen.getByLabelText(/^Prénom/)).toHaveValue('ModouX'),
    },
  };

  async function remplir(ecran: Ecran) {
    const fiche = servirLaFiche(ecran.chemin, ecran.donnee);
    // Les profils portent aussi l'espace actif, que d'autres écrans lisent.
    api.sur('GET', '/api/me/profiles', () => {
      if (ecran.chemin === '/api/me/profiles' && fiche.statut !== 200) throw new ApiError(fiche.statut, { message: 'Erreur' });
      return { data: PROFILS, meta: { active_profile_id: 'agent:7', count: 1 } };
    });
    ecran.servir?.(fiche);
    const { relire } = ouvrir(ecran.ui);
    await ecran.saisir();
    ecran.gardee();
    return { fiche, relire };
  }

  it.each(Object.keys(ECRANS))('%s : une relecture en 503 garde la saisie, un refus la remplace', async (nom) => {
    const ecran = ECRANS[nom]!;
    const { fiche, relire } = await remplir(ecran);

    fiche.statut = 503;
    await relire();
    ecran.gardee();

    fiche.statut = 403;
    await relire();
    expect(ecran.gardee).toThrow();
    expect(screen.getAllByRole('alert').length).toBeGreaterThan(0);
  });

  it('les avis à laisser qui ne se lisent pas se réessaient', async () => {
    const fiche = servirLaFiche('/api/me/review-opportunities', AVIS_A_LAISSER);
    fiche.statut = 503;
    ouvrir(<ProfileReviewsList roles={['customer']} />);
    const reprise = await screen.findByRole('button', { name: 'Réessayer' });

    fiche.statut = 200;
    await userEvent.click(reprise);
    expect(await screen.findByLabelText(/Votre commentaire/)).toBeInTheDocument();
  });
});
