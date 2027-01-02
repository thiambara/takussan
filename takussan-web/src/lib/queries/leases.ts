'use client';

import { useQuery } from '@tanstack/react-query';
import { useLocale } from 'next-intl';
import { useApiMutation, useApiQuery } from '@/hooks/useApiQuery';
import { useAuth } from '@/context/AuthContext';
import { apiRequest, buildQueryString, type ApiError, type RequestOptions } from '@/lib/api';
import type { ApiResponse, PaginatedResponse, SpatieQueryParams } from '@/types/api';
import type { BookingStatus } from '@/types/booking';
import type { CustomerListItem } from '@/types/customer';
import type { DeclarationDeReprise, Guarantor, Lease, LeaseDefaults, LeasePayment, LeaseSignatureRole } from '@/types/lease';
import type { PropertyListItem } from '@/types/property';
import { cheminApi, requete } from '@/lib/chemin-api';
import type { TermesDuBail } from '@/lib/schemas/lease';
import { agencyReportingKeys } from './agency-reporting';
import { choixDuBailKeys } from './cles-des-familles';
import { lireToutesLesPages, PAR_PAGE_MAX } from './toutes-les-pages';

/**
 * React Query hooks for the Lease resource.
 */

const LIST_FIELDS: string[] = [
  'id',
  'reference_number',
  'type',
  'status',
  'start_date',
  'end_date',
  'monthly_rent',
  'sale_price',
  'currency',
  'deposit_amount',
  'property_id',
  'tenant_id',
  'landlord_id',
  'created_at',
];

// P150.03 (TCK-1284) — pas de `search` : `GET /api/leases` ne déclare aucun `filter[search]` (400).
export type UseLeasesParams = {
  status?: string;
  property_id?: number;
  tenant_id?: number;
  page?: number;
  per_page?: number;
};

export function useLeases(params: UseLeasesParams = {}) {
  const filter: Record<string, string | number> = {};
  if (params.status) filter.status = params.status;
  if (params.property_id) filter.property_id = params.property_id;
  if (params.tenant_id) filter.tenant_id = params.tenant_id;

  const spatieParams: SpatieQueryParams = {
    fields: {
      leases: LIST_FIELDS,
      // `main_photo_url` is computed (Spatie media library), not a DB column —
      // omit from sparse fieldset; PropertyResource emits it anyway.
      properties: ['id', 'title', 'slug'],
    },
    filter,
    include: ['property'],
    sort: ['-created_at'],
    page: params.page ?? 1,
    per_page: params.per_page ?? 20,
  };

  return useApiQuery<PaginatedResponse<Lease>>(
    ['leases', 'list', params],
    '/api/leases',
    { params: spatieParams },
  );
}

// TCK-1042 (P70.07) — le crochet de la coque vit dans son propre fichier : la coque de `/app`
// l'importe de là, sans embarquer les 42 exports de ce module (le bundler ne les élague pas).
export { useActiveLeaseSummaries, type ActiveLeaseSummary } from './leases-active-summaries';

/**
 * TCK-776 (P15.09) — les biens que le sélecteur du bail propose : tous, sauf ceux qu'on a vendus,
 * archivés ou déjà loués. L'API n'exige aucun statut pour ouvrir un bail (`StoreLeaseRequest`) ;
 * ne demander que `available` cachait le bien neuf (`draft`) et celui en modération.
 */
export const STATUTS_BIEN_POUR_UN_BAIL = [
  'available',
  'under_maintenance',
  'unavailable',
  'pending',
  'draft',
  'published',
  'pending_review',
  'rejected',
] as const;

/** Ce que le formulaire du bail lit d'un bien, dans la liste comme seul (`useBienNommePourUnBail`). */
const LECTURE_DU_BIEN_DU_BAIL: SpatieQueryParams = {
  fields: {
    properties: [
      'id',
      'reference_number',
      'title',
      'slug',
      'price',
      'currency',
      'type',
      'contract_type',
      'status',
      'visibility',
      'created_at',
      // TCK-997 — la clé de `include=owner` : le récapitulatif nomme le titulaire du bien.
      'user_id',
    ],
  },
  // TCK-2643 — `occupancy` : l'étape « Bien » propose les biens VACANTS d'abord (TCK-2637).
  include: ['owner', 'occupancy'],
};

/**
 * TCK-1371 (P135.04) — TOUS les biens louables, page par page. Une seule page de 100, sans
 * recherche, laissait hors du sélecteur les biens qui venaient après dans l'ordre alphabétique.
 */
export function useLeasePropertyOptions() {
  const locale = useLocale();
  const { token } = useAuth();
  const spatieParams: SpatieQueryParams = {
    ...LECTURE_DU_BIEN_DU_BAIL,
    filter: { status: STATUTS_BIEN_POUR_UN_BAIL },
    sort: ['title'],
  };

  return useQuery<PaginatedResponse<PropertyListItem>, ApiError>({
    queryKey: choixDuBailKeys.biens(),
    queryFn: ({ signal }) =>
      lireToutesLesPages((page) =>
        apiRequest<PaginatedResponse<PropertyListItem>>(
          cheminApi`/api/properties${requete(buildQueryString({ ...spatieParams, page, per_page: PAR_PAGE_MAX }))}`,
          { token: token ?? undefined, locale, signal },
        ),
      ),
  });
}

/**
 * TCK-3604 (P300.02) — le bien que `?property=` nomme, quand la liste ci-dessus ne le porte pas : lu seul, quel que soit
 * son statut, pour le retenir (loué et sans bail en cours) ou dire pourquoi il ne l'est pas. Une liste vide : introuvable.
 */
export function useBienNommePourUnBail(propertyId: number) {
  return useApiQuery<PaginatedResponse<PropertyListItem>>(
    choixDuBailKeys.bienNomme(propertyId),
    '/api/properties',
    { params: { ...LECTURE_DU_BIEN_DU_BAIL, filter: { id: propertyId }, per_page: 1 } },
  );
}

/**
 * TCK-1371 (P135.04) — TOUS les baux en cours, page par page, pour le choix du bail d'un état des
 * lieux. Une page de 50 laissait les plus anciens hors de l'écran, sans recherche.
 * TCK-1438 (P162.05) — en cours : `active` et `terminating`, dont l'état des lieux de sortie approche.
 */
export function useAllOngoingLeases() {
  const locale = useLocale();
  const { token } = useAuth();

  return useQuery<PaginatedResponse<Lease>, ApiError>({
    queryKey: ['leases', 'list', { status: 'active,terminating', toutes: true }],
    queryFn: ({ signal }) =>
      lireToutesLesPages((page) =>
        apiRequest<PaginatedResponse<Lease>>(
          cheminApi`/api/leases${requete(
            buildQueryString({
              fields: { leases: LIST_FIELDS, properties: ['id', 'title', 'slug'] },
              filter: { status: 'active,terminating' },
              include: ['property'],
              sort: ['-created_at'],
              page,
              per_page: PAR_PAGE_MAX,
            }),
          )}`,
          { token: token ?? undefined, locale, signal },
        ),
      ),
  });
}

/** Un locataire proposé : le bailleur n'en reçoit ni le téléphone ni l'e-mail. */
type LocataireProposable = Pick<CustomerListItem, 'id' | 'first_name' | 'last_name' | 'user_id'> & Partial<Pick<CustomerListItem, 'phone' | 'email'>>;

/**
 * Les locataires à proposer. Le personnel cherche dans les fiches de l'agence ; le bailleur (`bienDuBailleur`, TCK-3699),
 * parmi les clients de ses réservations et de ses baux pour ce bien : l'API lui ferme les fiches. `0` : aucun bien choisi.
 */
export function useLeaseCustomerOptions(search?: string, bienDuBailleur?: number) {
  const spatieParams: SpatieQueryParams = {
    fields: {
      customers: [
        'id',
        'first_name',
        'last_name',
        'email',
        'phone',
        'status',
        'pipeline_stage',
        'created_at',
        // TCK-2643 — le compte du locataire : sans lui, « Envoyer à la signature » est refusé (422).
        'user_id',
      ],
    },
    filter: search ? { search } : {},
    sort: ['last_name', 'first_name'],
    per_page: 50,
  };

  const duBailleur = bienDuBailleur !== undefined;

  return useApiQuery<{ readonly data: readonly LocataireProposable[] }>(
    duBailleur ? ['leases', 'tenant-options', bienDuBailleur, search ?? ''] : [...choixDuBailKeys.clients(), search ?? ''],
    duBailleur ? '/api/leases/tenant-options' : '/api/customers',
    duBailleur
      ? { params: { extra: { property_id: bienDuBailleur, ...(search ? { search } : {}) } }, enabled: bienDuBailleur > 0 }
      : { params: spatieParams },
  );
}

/**
 * TCK-2643 — le locataire du bail lu par son identifiant : `?customer=`, la réservation d'origine,
 * ou une fiche proposée au doublon. Le formulaire le nomme et lit son compte (`user_id`) : sans
 * compte, « Envoyer à la signature » lui est fermé.
 */
export function useLeaseCustomer(customerId: number | null | undefined) {
  return useApiQuery<ApiResponse<CustomerListItem>>(
    choixDuBailKeys.client(customerId ?? 0),
    cheminApi`/api/customers/${customerId ?? 0}`,
    // Un `show` rend la ressource entière et ignore `fields` (P60.03) : rien à lui envoyer.
    { enabled: Boolean(customerId && customerId > 0) },
  );
}

export type LeasePropertyLite = {
  id: number;
  title: string;
  slug: string;
  main_photo_url: string | null;
};

// TCK-2780 — `show` ne rend le locataire que sous `include=tenant`, borné par `fields[customers]` :
// ce bloc n'a que les clés de `CHAMPS_DU_LOCATAIRE_DE_LA_FICHE`.
export type LeaseTenantLite = {
  id: number;
  // Le compte du locataire : « Envoyer pour signature » (bloqué sans compte), « Réviser » (locataire prévenu).
  user_id: number | null;
  // TCK-2645 — `CustomerResource` : le nom (« Bail de … ») et le téléphone (Appeler / WhatsApp).
  first_name?: string | null;
  last_name?: string | null;
  phone?: string | null;
  // Les initiales d'un locataire sans nom (`initialesDe`).
  email?: string | null;
};

/**
 * TCK-2780 — ce que la fiche du bail lit du locataire (`LeaseDetail`, `gestes.ts`, `FeuilleDeRevision`,
 * `AbandonnerLeBrouillon`) : `show` ne rend que ces clés sous `include=tenant` (`fields[customers]`).
 */
export const CHAMPS_DU_LOCATAIRE_DE_LA_FICHE = ['id', 'user_id', 'first_name', 'last_name', 'phone', 'email'];

export type LeaseWithRelations = Lease & {
  tenant?: LeaseTenantLite | null;
  payments?: LeasePayment[];
  property?: LeasePropertyLite;
};

/**
 * `GET /api/leases/{id}`. TCK-2780 — `avecLocataire` : la fiche du bail, qui nomme le locataire et
 * l'appelle, le demande avec ses seules clés ; l'onglet « Location » du bien (`useLocationDuBien`) n'en
 * lit rien et ne le reçoit pas. Le segment de clé vient après l'identifiant : les invalidations par
 * préfixe `['leases', 'detail', id]` atteignent les deux lectures.
 */
export function useLease(id: number | null | undefined, { avecLocataire = false }: { readonly avecLocataire?: boolean } = {}) {
  const spatieParams: SpatieQueryParams = {
    // TCK-2645 — les parties nommées de l'en-tête (TCK-2642 : `landlord` et `agent` lus à la main par
    // `show`). Ni `attention` (les motifs de la file, au personnel), ni `due_summary` : l'état du mois
    // se lit sur les échéances, qui portent l'identifiant que les gestes visent.
    // TCK-2912 — la fiche seule demande aussi ce que TCK-2906 calcule pour elle : la ligne
    // « Interventions (n) » du dossier et les comptes des onglets « Documents (n) » / « Historique (n) ».
    ...(avecLocataire
      ? {
          include: ['property', 'landlord', 'agent', 'tenant', 'maintenance_summary', 'documentsCount', 'historyCount'],
          fields: { customers: CHAMPS_DU_LOCATAIRE_DE_LA_FICHE },
        }
      : { include: ['property', 'landlord', 'agent'] }),
  };

  return useApiQuery<ApiResponse<LeaseWithRelations>>(
    ['leases', 'detail', id, avecLocataire ? 'locataire' : 'sans-locataire'],
    cheminApi`/api/leases/${id ?? 0}`,
    {
      params: spatieParams,
      enabled: Boolean(id),
    },
  );
}

const LEASE_PAYMENT_FIELDS: string[] = [
  'id',
  'lease_id',
  'amount',
  'currency',
  'payment_method',
  'payment_type',
  'period_start',
  'period_end',
  'due_date',
  'paid_at',
  'status',
  'paid_amount',
  'remaining_amount',
  'late_fee_amount',
  'late_fee_applied_at',
  'late_fee_paid_at',
  'late_fee_refund_amount',
  'late_fee_outstanding',
  'late_fee_payable_online',
  'amount_due',
  // TCK-2778 — les verdicts de la pénalité seule (relance notée, lien qui ne fait payer qu'elle).
  'late_fee_reminder_allowed',
  'late_fee_link_allowed',
  'receipt_available',
  'is_overdue',
  'reference_number',
  'notes',
];

/** La borne de l'API (`AbstractModel::PER_PAGE_MAX`). */
export const LEASE_PAYMENTS_PER_PAGE = 100;

/** Garde-fou de la boucle : 50 pages de 100, soit plus de 400 ans d'échéances mensuelles. */
const LEASE_PAYMENTS_MAX_PAGES = 50;

/**
 * TCK-1178 (P100.01) — TOUTES les échéances d'un bail, de la plus ancienne à la plus récente.
 *
 * ⚠ Une seule page de 100 ne suffit pas : un bail à terme est généré en entier à l'activation (un
 * bail mensuel de 9 ans en compte 108), et les échéances absentes de la page manquaient à
 * l'échéancier, au compte des retards de la fiche et au dialogue d'encaissement. Les pages
 * suivantes sont donc lues jusqu'à la dernière, et rendues sous la forme d'une seule page.
 */
export async function fetchAllLeasePayments(
  leaseId: number,
  options: Omit<RequestOptions, 'method' | 'body'> = {},
): Promise<PaginatedResponse<LeasePayment>> {
  const data: LeasePayment[] = [];
  let derniere: PaginatedResponse<LeasePayment> | null = null;
  for (let page = 1; page <= LEASE_PAYMENTS_MAX_PAGES; page++) {
    const qs = buildQueryString({
      // P100.05 (TCK-1186) — `fields` inerte : `LeasePaymentController::index` lit `sort` et `per_page` à la main
      // (TCK-1178), sans `buildQuery` (`LeasePayment::$queryFields` vide).
      fields: { lease_payments: LEASE_PAYMENT_FIELDS },
      // TCK-1842 (P186.03) — pas de `filter[lease_id]` : le bail vient de la route.
      sort: ['due_date'],
      page,
      per_page: LEASE_PAYMENTS_PER_PAGE,
    });
    derniere = await apiRequest<PaginatedResponse<LeasePayment>>(
      `${cheminApi`/api/leases/${leaseId}/payments`}?${qs}`,
      options,
    );
    data.push(...derniere.data);
    if (page >= (derniere.meta?.last_page ?? 1)) break;
  }
  return {
    data,
    meta: { current_page: 1, last_page: 1, per_page: data.length, total: derniere?.meta?.total ?? data.length },
  };
}

export function useLeasePayments(leaseId: number | null | undefined) {
  const locale = useLocale();
  const { token } = useAuth();

  return useQuery<PaginatedResponse<LeasePayment>, ApiError>({
    queryKey: ['leases', 'payments', leaseId],
    queryFn: ({ signal }) =>
      fetchAllLeasePayments(leaseId ?? 0, { token: token ?? undefined, locale, signal }),
    enabled: Boolean(leaseId),
  });
}

export type CreateLeasePayload = {
  property_id: number;
  tenant_id: number;
  agency_id?: number;
  booking_id?: number;
  type: 'residential_rent' | 'commercial_rent' | 'seasonal_rent' | 'sale';
  start_date: string;
  end_date?: string;
  monthly_rent?: number;
  sale_price?: number;
  deposit_amount: number;
  payment_frequency?: 'monthly' | 'quarterly' | 'yearly';
  payment_day?: number;
  entry_month_billing?: 'prorated' | 'full' | 'free';
  terms?: string;
  special_conditions?: string;
  // TCK-2679 — les charges mensuelles, terme du bail. TCK-2643 — la pénalité et l'indemnité dès la
  // création (`StoreLeaseRequest`), préremplies par `useLeaseDefaults`.
  monthly_charges?: number;
  late_fee_percent?: number;
  late_fee_grace_days?: number;
  early_termination_penalty_months?: number;
  // TCK-2912 — le préavis, en jours (1 à 365, TCK-2906).
  notice_period_days?: number;
  // TCK-3626 — le personnel seul, jamais `commission_rate` : sur une location, il figerait le taux des reversements.
  commission_amount?: number;
};

export function useCreateLease() {
  return useApiMutation<ApiResponse<Lease>, CreateLeasePayload>(
    { path: '/api/leases', method: 'POST' },
    { idempotence: true, invalidate: [['leases', 'list']] },
  );
}

/**
 * TCK-596 §4B (ADR-0042 §6) — la voie PAPIER : le contrat signé hors plateforme, numérisé (PDF ou
 * image, 10 Mo), est obligatoire. La signature en ligne passe par les trois crochets suivants.
 */
export type ActivateLeaseOnPaperPayload = { contract: File } & Partial<DeclarationDeReprise>;

export function useActivateLease(id: number) {
  return useApiMutation<ApiResponse<Lease>, ActivateLeaseOnPaperPayload>(
    {
      path: cheminApi`/api/leases/${id}/activate`,
      method: 'POST',
      formData: true,
      body: (vars) => {
        const fd = new FormData();
        fd.append('contract', vars.contract);
        // TCK-3756 — ce qui était réglé avant Takussan ; un formulaire multipart ne porte que du texte.
        if (vars.rent_settled_until !== undefined) fd.append('rent_settled_until', vars.rent_settled_until);
        if (vars.deposit_settled !== undefined) fd.append('deposit_settled', vars.deposit_settled ? '1' : '0');
        if (vars.arrears_rent !== undefined) fd.append('arrears_rent', String(vars.arrears_rent));
        return fd;
      },
    },
    {
      relireSurErreur: true,
      invalidate: [
        ['leases', 'list'],
        ['leases', 'detail', id],
        ['leases', 'payments', id],
      ],
    },
  );
}

/**
 * TCK-2643 — ce qu'un bail neuf reprend du bien, de l'agence et de la plateforme, avec la source de
 * chaque valeur. Lu dès qu'un bien est choisi ; rien n'est écrit. `leaseId` : le brouillon à faire signer (TCK-3540).
 */
export function useLeaseDefaults(propertyId: number | null | undefined, leaseId?: number) {
  return useApiQuery<ApiResponse<LeaseDefaults>>(
    ['leases', 'defaults', propertyId ?? 0, ...(leaseId === undefined ? [] : [leaseId])],
    cheminApi`/api/leases/defaults${requete(new URLSearchParams({ property_id: String(propertyId ?? 0), ...(leaseId === undefined ? {} : { lease_id: String(leaseId) }) }))}`,
    // TCK-2832 — relus au retour sur l'onglet : « Modifier » ouvre les réglages de l'agence dans un
    // autre onglet, et le réglage changé là préremplit ici les champs que l'agent n'a pas touchés.
    { enabled: Boolean(propertyId && propertyId > 0), staleTime: 0 },
  );
}

/**
 * TCK-2643 — « Envoyer à la signature » depuis la création : l'identifiant du bail n'existe qu'APRÈS
 * le POST, il se passe donc à l'appel (`useRequestLeaseSignature` le lie au rendu).
 */
export function useDemanderLaSignature() {
  return useApiMutation<ApiResponse<Lease>, { readonly leaseId: number; readonly reprise?: DeclarationDeReprise }>(
    { path: (vars) => cheminApi`/api/leases/${vars.leaseId}/signature-request`, method: 'POST', body: (vars) => vars.reprise },
    { invalidate: [['leases', 'list']] },
  );
}

/** TCK-596 §4B (ADR-0042 §1) — le gestionnaire fige le contrat ; le bail passe `pending_signature`. */
export function useRequestLeaseSignature(id: number) {
  return useApiMutation<ApiResponse<Lease>, DeclarationDeReprise | void>(
    { path: cheminApi`/api/leases/${id}/signature-request`, method: 'POST' },
    { invalidate: [['leases', 'list'], ['leases', 'detail', id]] },
  );
}

export type LeaseSignatureCodeSent = { channel: 'sms' | 'mail'; destination: string };

/** TCK-596 §4B (ADR-0042 §2) — envoie au signataire le code qui vaut signature. */
export function useSendLeaseSignatureCode(id: number) {
  return useApiMutation<ApiResponse<LeaseSignatureCodeSent>, { role: LeaseSignatureRole; expected_version?: string }>({
    path: cheminApi`/api/leases/${id}/signature/otp`,
    method: 'POST',
  });
}

/** TCK-596 §4B — saisit le code ; la seconde signature active le bail (échéancier compris). */
export function useSignLease(id: number) {
  return useApiMutation<ApiResponse<Lease>, { role: LeaseSignatureRole; code: string; expected_version?: string }>(
    { path: cheminApi`/api/leases/${id}/signature`, method: 'POST' },
    {
      relireSurErreur: true,
      invalidate: [
        ['leases', 'list'],
        ['leases', 'detail', id],
        ['leases', 'payments', id],
      ],
    },
  );
}

/**
 * TCK-3578 (P304.03) — les termes d'un brouillon, les seules clés changées. L'historique se relit : la modification y
 * est journalisée. Un refus (`lease.terms_locked`, bail signé entre-temps) relit la fiche, dont le geste disparaît.
 */
export function useModifierLesTermes(id: number) {
  return useApiMutation<ApiResponse<Lease>, Partial<TermesDuBail>>(
    { path: cheminApi`/api/leases/${id}`, method: 'PATCH' },
    {
      relireSurErreur: true,
      // La feuille se remplit de la lecture : rouverte, elle remontrerait les anciens termes.
      attendreLaRelecture: true,
      invalidate: [
        ['leases', 'detail', id],
        ['leases', 'historique', id],
        ['leases', 'list'],
      ],
    },
  );
}

/** P351.07 (ADR-0049) — l'administrateur complète, une fois, l'agent et la commission d'un bail activé par le bailleur. */
export function useCompleterLaCommission(id: number) {
  return useApiMutation<ApiResponse<Lease>, { commission_amount: number; agent_id?: number }>(
    { path: cheminApi`/api/leases/${id}`, method: 'PATCH' },
    {
      relireSurErreur: true,
      attendreLaRelecture: true,
      invalidate: [
        ['leases', 'detail', id],
        ['leases', 'historique', id],
        ['leases', 'list'],
      ],
    },
  );
}

export type ReviewRentPayload = {
  new_rent: number;
  reason: string;
  effective_date?: string;
  force?: boolean;
};

export function useReviewLeaseRent(id: number) {
  return useApiMutation<ApiResponse<Lease>, ReviewRentPayload>(
    { path: cheminApi`/api/leases/${id}/rent`, method: 'PATCH' },
    {
      invalidate: [
        ['leases', 'list'],
        // TCK-2912 — révisé depuis la file, le bail quitte le motif « Révision possible » : les comptes des onglets aussi.
        ['leases', 'summary'],
        ['leases', 'detail', id],
        // TCK-2645 — l'API réécrit les loyers en attente à partir de la date d'effet
        // (`RentReviewService::rewriteUpcomingRentPayments`) : l'échéancier de la fiche se relit.
        ['leases', 'payments', id],
      ],
    },
  );
}

/**
 * TCK-681 (P13.01) — un loyer reçu RÈGLE l'échéance existante, par la voie gardée de l'API (verrou,
 * checkout ouvert, caution). La création d'échéance (`POST /api/leases/{id}/payments`) n'écrit
 * qu'une ligne en attente et refuse `paid_at` : l'écran ne s'en sert plus pour encaisser.
 */
export type MarkLeasePaymentPaidPayload = {
  paymentId: number;
  paid_at?: string;
  payment_method?: 'cash' | 'bank_transfer' | 'mobile_money' | 'check' | 'card';
  transaction_id?: string;
};

export function useMarkLeasePaymentPaid(leaseId: number) {
  return useApiMutation<ApiResponse<LeasePayment>, MarkLeasePaymentPaidPayload>(
    {
      path: ({ paymentId }) => cheminApi`/api/lease-payments/${paymentId}/mark-paid`,
      method: 'POST',
      body: ({ paymentId: _paymentId, ...rest }) => rest,
    },
    {
      invalidate: [
        ['leases', 'detail', leaseId],
        ['leases', 'payments', leaseId],
        ['leases', 'list'],
        // P322.05 — l'accueil, la fiche du bien et « Impayés » lisent les échéances par l'historique.
        ['payments', 'history'],
        agencyReportingKeys.finance,
      ],
    },
  );
}

/** TCK-4062 (ADR-0174) — une part du prix d'une vente, reçue ; 422 `lease_payment.exceeds_sale_price` au-delà du reste. */
export function useRecordSalePayment(leaseId: number) {
  return useApiMutation<ApiResponse<LeasePayment>, Omit<MarkLeasePaymentPaidPayload, 'paymentId'> & { amount: number }>(
    { path: cheminApi`/api/leases/${leaseId}/sale-payments`, method: 'POST' },
    {
      invalidate: [
        ['leases', 'detail', leaseId],
        ['leases', 'payments', leaseId],
        ['leases', 'list'],
        ['payments', 'history'],
        agencyReportingKeys.finance,
      ],
    },
  );
}

/**
 * TCK-593 — le gestionnaire constate qu'une pénalité de retard a été réglée hors ligne (à l'agence).
 * 409 si rien n'est dû ; le locataire n'y a pas droit (403).
 */
export type MarkLateFeePaidPayload = {
  paymentId: number;
  paid_at?: string;
  payment_method?: string;
  /**
   * Passe 2 (M5) — un checkout en ligne qui inclut la pénalité est ouvert : le personnel passe
   * outre, motif obligatoire. Le checkout écarté, payé quand même, sera signalé en double.
   */
  override_open_checkout?: boolean;
  override_reason?: string;
};

export function useMarkLateFeePaid(leaseId: number) {
  return useApiMutation<ApiResponse<LeasePayment>, MarkLateFeePaidPayload>(
    {
      path: ({ paymentId }) => cheminApi`/api/lease-payments/${paymentId}/late-fee/mark-paid`,
      method: 'POST',
      body: ({ paymentId: _paymentId, ...rest }) => rest,
    },
    {
      invalidate: [
        ['leases', 'payments', leaseId],
        ['leases', 'detail', leaseId],
        ['payments', 'history'],
        agencyReportingKeys.finance,
      ],
    },
  );
}

/**
 * TCK-608 — « Doublon remboursé » : l'agence constate avoir rendu au locataire un encaissement en double
 * de l'échéance. Sous second facteur ; 409 s'il n'y a rien à constater.
 */
export function useMarkDuplicateRefunded(leaseId: number) {
  return useApiMutation<ApiResponse<LeasePayment>, { paymentId: number }>(
    {
      path: ({ paymentId }) => cheminApi`/api/lease-payments/${paymentId}/duplicate-refunded`,
      method: 'POST',
      body: () => ({}),
    },
    {
      invalidate: [
        ['leases', 'payments', leaseId],
        ['leases', 'detail', leaseId],
      ],
    },
  );
}

/** P349.01 — l'agence annule un encaissement saisi à la main par erreur, motif obligatoire : l'échéance redevient due. */
export function useAnnulLeasePayment(leaseId: number) {
  return useApiMutation<ApiResponse<LeasePayment>, { paymentId: number; reason: string }>(
    {
      path: ({ paymentId }) => cheminApi`/api/lease-payments/${paymentId}/annul`,
      method: 'POST',
      body: ({ reason }) => ({ reason }),
    },
    {
      invalidate: [
        ['leases', 'payments', leaseId],
        ['leases', 'detail', leaseId],
        ['leases', 'list'],
        ['payments', 'history'],
        agencyReportingKeys.finance,
      ],
    },
  );
}

/** P349.04 — de même pour le règlement d'une pénalité, seul : elle redevient due, le loyer ne bouge pas. */
export function useAnnulLateFee(leaseId: number) {
  return useApiMutation<ApiResponse<LeasePayment>, { paymentId: number; reason: string }>(
    {
      path: ({ paymentId }) => cheminApi`/api/lease-payments/${paymentId}/late-fee/annul`,
      method: 'POST',
      body: ({ reason }) => ({ reason }),
    },
    {
      invalidate: [
        ['leases', 'payments', leaseId],
        ['leases', 'detail', leaseId],
        ['payments', 'history'],
        agencyReportingKeys.finance,
      ],
    },
  );
}

/** P345.04 — l'agence abandonne une échéance de loyer jamais encaissée, motif obligatoire. Sous second facteur. */
export function useWriteOffLeasePayment(leaseId: number) {
  return useApiMutation<ApiResponse<LeasePayment>, { paymentId: number; reason: string }>(
    {
      path: ({ paymentId }) => cheminApi`/api/lease-payments/${paymentId}/write-off`,
      method: 'POST',
      body: ({ reason }) => ({ reason }),
    },
    {
      invalidate: [
        ['leases', 'payments', leaseId],
        ['leases', 'detail', leaseId],
        ['payments', 'history'],
        agencyReportingKeys.finance,
      ],
    },
  );
}

export type IssuePaymentLinkPayload = { paymentId: number; regenerate?: boolean };

/**
 * TCK-602 (ADR-0051 §1) — le lien `/pay/{jeton}` d'une échéance, pour le locataire sans compte :
 * le lien actif (le même d'un appel à l'autre), ou un neuf avec `regenerate` (l'ancien rend 410).
 */
export function useIssuePaymentLink() {
  return useApiMutation<ApiResponse<{ url: string; expires_at: string | null }>, IssuePaymentLinkPayload>({
    path: ({ paymentId }) => {
      if (!Number.isSafeInteger(paymentId) || paymentId <= 0) throw new RangeError(String(paymentId));
      return cheminApi`/api/lease-payments/${paymentId}/payment-link`;
    },
    method: 'POST',
    body: ({ paymentId: _paymentId, ...rest }) => rest,
  });
}

export type GenerateSchedulePayload = {
  start_date?: string;
  end_date?: string;
};

export function useGenerateSchedule(leaseId: number) {
  // La route est `POST api/leases/{lease}/payments/generate-schedule`, et elle
  // rend `payments_created` (`LeaseController::generateSchedule`) — TCK-682.
  return useApiMutation<ApiResponse<{ payments_created: number }>, GenerateSchedulePayload>(
    { path: cheminApi`/api/leases/${leaseId}/payments/generate-schedule`, method: 'POST' },
    {
      // « Générer » s'efface quand les échéances sont lues : il resterait offert.
      attendreLaRelecture: true,
      invalidate: [
        ['leases', 'detail', leaseId],
        ['leases', 'payments', leaseId],
        ['payments', 'history'],
      ],
    },
  );
}

/** TCK-3758 (ADR-0152 § 5) — émettre les loyers des mois signalés que l'agence choisit (`AAAA-MM`). */
export function useIssueMissingRents(leaseId: number) {
  return useApiMutation<ApiResponse<{ payments_created: number }>, { readonly months: readonly string[] }>(
    { path: cheminApi`/api/leases/${leaseId}/missing-rents`, method: 'POST' },
    {
      relireSurErreur: true,
      invalidate: [
        ['leases', 'list'],
        ['leases', 'detail', leaseId],
        ['leases', 'payments', leaseId],
        ['payments', 'history'],
      ],
    },
  );
}

export type CreateGuarantorPayload = {
  first_name: string;
  last_name: string;
  phone?: string;
  email?: string;
  id_type?: 'id_card' | 'passport' | 'driving_license';
  id_number?: string;
  occupation?: string;
  employer?: string;
  monthly_income?: number;
  relationship_to_tenant?: string;
  notes?: string;
};

/**
 * TCK-695 — un garant tel que le rend `GET /api/leases/{id}/guarantors`
 * (`LeaseController::listGuarantors`) : les garants du pivot `lease_guarantor`, trois au plus.
 */
export type LeaseGuarantor = Pick<Guarantor, 'id' | 'first_name' | 'last_name' | 'phone' | 'email'> & {
  role: string | null;
  /** TCK-2762 — le lecteur peut modifier ce garant (`GuarantorPolicy::update`, la règle de `PUT /api/guarantors/{id}`). */
  can_edit?: boolean;
  /** TCK-2762 — sur une ligne modifiable seulement : une pièce est renseignée (type et numéro), sans son numéro. */
  id_on_file?: boolean;
  /** TCK-2762 — sur une ligne modifiable seulement : les baux qui portent ce garant (il est partagé). */
  leases_count?: number;
};

/**
 * TCK-695 — les garants du bail se lisent par leur route : `GET /api/leases/{id}` ignore
 * `include`, et l'ajout n'écrit pas `leases.guarantor_id`.
 */
export function useLeaseGuarantors(leaseId: number | null | undefined) {
  return useApiQuery<ApiResponse<LeaseGuarantor[]>>(
    ['leases', 'guarantors', leaseId],
    cheminApi`/api/leases/${leaseId ?? 0}/guarantors`,
    { enabled: Boolean(leaseId) },
  );
}

export function useCreateGuarantor(leaseId: number) {
  return useApiMutation<ApiResponse<Guarantor>, CreateGuarantorPayload>(
    { path: cheminApi`/api/leases/${leaseId}/guarantors`, method: 'POST' },
    {
      invalidate: [
        ['leases', 'detail', leaseId],
        ['leases', 'guarantors', leaseId],
      ],
    },
  );
}

/**
 * TCK-2762 — la fiche d'un garant (`GET /api/guarantors/{id}`), pour préremplir sa modification : la
 * pièce et le revenu n'y sont que masqués (ADR-0070).
 */
export function useGuarantor(guarantorId: number | null) {
  return useApiQuery<ApiResponse<Guarantor>>(['guarantors', 'detail', guarantorId], cheminApi`/api/guarantors/${guarantorId ?? 0}`, {
    enabled: guarantorId !== null,
  });
}

/**
 * TCK-2762 — modifier un garant (`PUT /api/guarantors/{id}`) depuis la fiche d'un bail. Le corps ne
 * porte que les champs CHANGÉS : la pièce et le revenu chiffrés ne s'écrasent pas d'un champ vide.
 */
export function useUpdateGuarantor(guarantorId: number, leaseId: number) {
  return useApiMutation<ApiResponse<Guarantor>, Partial<CreateGuarantorPayload>>(
    { path: cheminApi`/api/guarantors/${guarantorId}`, method: 'PUT' },
    {
      // La feuille se remplit de la lecture : rouverte, elle remontrerait l'ancien garant.
      attendreLaRelecture: true,
      invalidate: [
        ['leases', 'detail', leaseId],
        ['leases', 'guarantors', leaseId],
        ['guarantors', 'detail', guarantorId],
      ],
    },
  );
}

// TCK-088 — Deposit refund: state read + refund mutation.
export type DepositRefundState = {
  deposit_amount: number;
  deposit_refunded_amount: number;
  deposit_remaining: number;
  deposit_refunded_at: string | null;
  /** P355.03 — la restitution est enregistrée, son versement pas encore fait. */
  payout_pending?: boolean;
  deposit_refund_reason: string | null;
  state: 'none' | 'partial' | 'full';
  /** P351.02 (ADR-0159, point 4) — le bailleur l'a reçue et la détient : lui seul la rend. */
  held_by_landlord?: boolean;
  attachments: Array<{ id: number; name: string; url: string }>;
};

export function useDepositRefundState(leaseId: number | null | undefined) {
  return useApiQuery<ApiResponse<DepositRefundState>>(
    ['leases', 'deposit-refund', leaseId],
    cheminApi`/api/leases/${leaseId ?? 0}/deposit-refund`,
    { enabled: Boolean(leaseId) },
  );
}

// TCK-089 — Renouvellement / avenant + chaîne historique.
export type RenewLeasePayload = {
  start_date: string;
  end_date?: string;
  monthly_rent?: number;
  deposit_amount?: number;
  late_fee_percent?: number;
  late_fee_grace_days?: number;
  terms?: string;
  special_conditions?: string;
};

export function useRenewLease(leaseId: number) {
  return useApiMutation<ApiResponse<Lease>, RenewLeasePayload>(
    { path: cheminApi`/api/leases/${leaseId}/renew`, method: 'POST' },
    {
      invalidate: [
        ['leases', 'detail', leaseId],
        ['leases', 'list'],
        ['leases', 'chain', leaseId],
      ],
    },
  );
}

const CHAIN_FIELDS: string[] = [
  'id',
  'reference_number',
  'status',
  'start_date',
  'end_date',
  'monthly_rent',
  'deposit_amount',
  'late_fee_percent',
  'late_fee_grace_days',
  'terms',
  'renewed_from_lease_id',
  'currency',
];

export function useLeaseChain(leaseId: number | null | undefined) {
  return useApiQuery<{ data: Lease[] }>(
    ['leases', 'chain', leaseId],
    cheminApi`/api/leases/${leaseId ?? 0}/chain`,
    {
      params: { fields: { leases: CHAIN_FIELDS } },
      enabled: Boolean(leaseId),
    },
  );
}

// TCK-090 — Résiliation anticipée + pénalités.
export type RequestEarlyTerminationPayload = {
  effective_date: string;
  reason?: string;
  requested_by_role?: string;
};

export function useRequestEarlyTermination(leaseId: number) {
  return useApiMutation<ApiResponse<Lease>, RequestEarlyTerminationPayload>(
    { path: cheminApi`/api/leases/${leaseId}/early-termination`, method: 'POST' },
    {
      invalidate: [
        ['leases', 'detail', leaseId],
        ['leases', 'list'],
      ],
    },
  );
}

export function useCancelEarlyTermination(leaseId: number) {
  return useApiMutation<ApiResponse<Lease>, void>(
    { path: cheminApi`/api/leases/${leaseId}/early-termination`, method: 'DELETE' },
    {
      invalidate: [
        ['leases', 'detail', leaseId],
        ['leases', 'list'],
      ],
    },
  );
}

/** P355.02 — l'agence renonce à l'indemnité de départ encore due, motif obligatoire : le bail se clôt à sa date. Sous second facteur. */
export function useWaiveExitPenalty(leaseId: number) {
  return useApiMutation<ApiResponse<Lease>, { reason: string }>(
    { path: cheminApi`/api/leases/${leaseId}/early-termination/waive-penalty`, method: 'POST' },
    {
      invalidate: [
        ['leases', 'detail', leaseId],
        ['leases', 'list'],
        ['invoices'],
        agencyReportingKeys.finance,
      ],
    },
  );
}

/**
 * TCK-2764 — la réponse de `DELETE /api/leases/{id}` : la candidature d'origine telle qu'elle est
 * restée (l'abandon ne la ferme pas), `null` quand le bail n'est tiré d'aucune réservation.
 */
export type AbandonLeaseDraftResponse = {
  readonly data: {
    readonly id: number;
    readonly abandoned_at: string;
    readonly origin_booking: { readonly id: number; readonly status: BookingStatus } | null;
  };
};

/**
 * TCK-2764 — abandonner un brouillon jamais envoyé en signature (suppression douce). Seules les
 * listes se relisent : le détail du bail rend désormais 404, et l'écran quitte la fiche.
 */
export function useAbandonLeaseDraft(leaseId: number) {
  return useApiMutation<AbandonLeaseDraftResponse, { reason?: string }>(
    { path: cheminApi`/api/leases/${leaseId}`, method: 'DELETE' },
    {
      invalidate: [['leases', 'list']],
      retirer: () => [{ cle: ['leases', 'list'], estElle: (b: { readonly id: number }) => b.id === leaseId }],
    },
  );
}

/** TCK-2764 — le geste qui ferme la candidature d'origine : `reject` si `pending`, `cancel` si `confirmed`. */
export type FermetureDeCandidature = { readonly id: number; readonly geste: 'reject' | 'cancel'; readonly motif: string };

/**
 * TCK-2764 — fermer la candidature d'origine APRÈS l'abandon, par son geste existant (et ses avis) :
 * son identifiant n'est connu qu'à la réponse du `DELETE`, d'où le chemin composé à l'appel.
 */
export function useFermerLaCandidatureDOrigine() {
  return useApiMutation<ApiResponse<unknown>, FermetureDeCandidature>(
    {
      path: ({ id, geste }) => (geste === 'reject' ? cheminApi`/api/bookings/${id}/reject` : cheminApi`/api/bookings/${id}/cancel`),
      method: 'POST',
      // TCK-4091 (P391.04) — le motif part au candidat, comme depuis la feuille de décision.
      body: ({ geste, motif }) => (geste === 'reject' ? { reason_code: 'other', message: motif } : { reason: motif }),
    },
    { invalidate: [['bookings', 'list']] },
  );
}
