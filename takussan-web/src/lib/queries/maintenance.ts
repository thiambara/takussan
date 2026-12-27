'use client';

/**
 * TanStack Query wrappers for the maintenance domain.
 *
 * Every read funnels through `useApiQuery`, which serialises spatie
 * params (`fields[]`, `filter[]`, `include=`, `sort=`) — see
 * `docs/spatie-query-builder.md` and CLAUDE.md → "API — Conventions
 * frontend". Every write goes through `useApiMutation` so we stay
 * consistent with the rest of the app.
 */

import type { AgencySuspension } from '@/types/agency-suspension';
import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import { useApiMutation, useApiQuery } from '@/hooks/useApiQuery';
import { erreurRemplaceLEcran } from '@/lib/nature-de-l-erreur';
import { DUREE_URL_SIGNEE_MEDIA_MS, rafraichirAvantExpiration } from '@/lib/url-signee';
import type { PaginatedResponse, ApiResponse, SpatieQueryParams } from '@/types/api';
import type { ServiceProviderProfileSummary } from '@/lib/queries/service-providers';
import { SERVICE_PROVIDER_PROFILE_FIELDS } from '@/lib/queries/service-providers';
import type {
  MaintenanceCategory,
  MaintenancePriority,
  MaintenanceQuoteLineKind,
  MaintenanceRequest,
  MaintenanceRescheduleRequest,
  MaintenanceStatus,
} from '@/types/maintenance';
import type {
  MaintenanceCompleteInput,
  MaintenanceCreateInput,
  MaintenanceStatusInput,
  MaintenanceUpdateInput,
} from '@/lib/schemas/maintenance';
import { cheminApi } from '@/lib/chemin-api';

/** Keys used as TanStack Query cache keys — centralise for invalidation. */
export const maintenanceKeys = {
  all: ['maintenance'] as const,
  list: (params?: MaintenanceListParams) => ['maintenance', 'list', params ?? {}] as const,
  byProperty: (propertyId: number, params?: MaintenanceListParams) =>
    ['maintenance', 'property', propertyId, params ?? {}] as const,
  detail: (id: number) => ['maintenance', 'detail', id] as const,
  /** TCK-2786 — le journal d'une demande. */
  journal: (id: number) => ['maintenance', 'journal', id] as const,
};

/** Sparse fieldsets — keep responses minimal (CLAUDE.md rule #1). */
const LIST_FIELDS = [
  'id',
  'property_id',
  'lease_id',
  'requester_id',
  'assigned_to',
  'title',
  'category',
  'priority',
  'status',
  'scheduled_at',
  'completed_at',
  'actual_cost',
  'accepted_at',
  'created_at',
] as const;

/** TCK-592 (P17) — `agency_id` : sans lui, l'agence du bien ne se charge pas dans la liste. */
const LIST_PROPERTY_FIELDS = ['id', 'title', 'slug', 'agency_id'] as const;

export interface MaintenanceListParams {
  /** TCK-1727 — un statut, ou plusieurs (`filter[status]=a,b`, filtre exact de l'API). */
  readonly status?: MaintenanceStatus | readonly MaintenanceStatus[];
  readonly priority?: MaintenancePriority;
  readonly category?: MaintenanceCategory;
  readonly property_id?: number;
  /** TCK-2919 — les interventions d'un bail (`filter[lease_id]`, lien « Interventions » de la fiche du bail). */
  readonly lease_id?: number;
  /** TCK-3958 — les interventions des biens dont le lecteur est le bailleur (`filter[as_landlord]`). */
  readonly as_landlord?: boolean;
  readonly page?: number;
  readonly per_page?: number;
  readonly sort?: string;
  readonly search?: string;
}

function toSpatieParams(
  params: MaintenanceListParams | undefined,
  fields: readonly string[],
): SpatieQueryParams {
  const filter: SpatieQueryParams['filter'] = {};
  if (typeof params?.status === 'string') filter.status = params.status;
  else if (params?.status?.length) filter.status = params.status.join(',');
  if (params?.priority) filter.priority = params.priority;
  if (params?.category) filter.category = params.category;
  if (params?.property_id) filter.property_id = params.property_id;
  if (params?.lease_id) filter.lease_id = params.lease_id;
  if (params?.as_landlord) filter.as_landlord = 1;
  if (params?.search) filter.search = params.search;

  return {
    fields: { maintenance_requests: [...fields], properties: [...LIST_PROPERTY_FIELDS] },
    filter: Object.keys(filter).length ? filter : undefined,
    // TCK-592 (P17) — le bien (quartier) et son agence : « Mes interventions » les nomme.
    include: ['property'],
    // TCK-702 (P16.02) — une recherche se classe par pertinence côté API (TCK-281), et
    // `defaultSorts()` s'efface devant tout `sort=` explicite : pas de tri par défaut ici.
    sort: params?.sort ?? (params?.search ? undefined : '-created_at'),
    page: params?.page,
    per_page: params?.per_page ?? 20,
  };
}

/**
 * TCK-592 (P14) — la liste dit si « Nouvelle demande » mène quelque part : le prestataire prenait
 * un 403 en la suivant.
 */
export type MaintenanceListResponse = PaginatedResponse<MaintenanceRequest> & {
  readonly meta: PaginatedResponse<MaintenanceRequest>['meta'] & {
    readonly abilities?: { readonly can_create: boolean };
    /** TCK-3617 — pourquoi une panne ne se signale plus, et l'assistance à joindre. */
    readonly agency_suspension?: AgencySuspension | null;
  };
};

/** `GET /api/maintenance-requests` (visible-to-user scope + spatie filters). */
export function useMaintenanceRequests(params?: MaintenanceListParams) {
  return useApiQuery<MaintenanceListResponse>(
    maintenanceKeys.list(params),
    '/api/maintenance-requests',
    { params: toSpatieParams(params, LIST_FIELDS) },
  );
}

/** `GET /api/properties/{property}/maintenance-requests` (history per bien). */
export function useMaintenanceHistoryForProperty(
  propertyId: number | null,
  params?: MaintenanceListParams,
) {
  return useApiQuery<PaginatedResponse<MaintenanceRequest>>(
    maintenanceKeys.byProperty(propertyId ?? 0, params),
    cheminApi`/api/properties/${propertyId}/maintenance-requests`,
    {
      params: toSpatieParams(params, LIST_FIELDS),
      enabled: propertyId !== null && propertyId > 0,
    },
  );
}

/** `GET /api/maintenance-requests/{id}`. */
export function useMaintenanceRequest(id: number | null) {
  return useApiQuery<ApiResponse<MaintenanceRequest>>(
    maintenanceKeys.detail(id ?? 0),
    cheminApi`/api/maintenance-requests/${id}`,
    {
      params: {
        include: ['property', 'requester', 'assignee', 'quoteDecisionBy'],
      },
      enabled: id !== null && id > 0,
      // TCK-1024 — les pièces de `media` (galerie, devis) sont des URL signées de 30 min.
      ...rafraichirAvantExpiration(DUREE_URL_SIGNEE_MEDIA_MS),
    },
  );
}

/**
 * P262.06 (TCK-3162) — la fiche qu'une CARTE de liste lit pour ses gestes et l'adresse (`abilities`, `access`,
 * servis au détail seulement), ou `undefined` : pas encore lue, ou qui n'est plus lisible (403, 404). React Query
 * garde la dernière réponse à côté de l'erreur ; la carte en gardait les gestes. Une panne, elle, ne retire rien.
 *
 * Quand la fiche se perd, les listes sont relues, une fois : la ligne en sort si l'API ne la rend plus.
 */
export function useFicheDUneCarte(id: number): MaintenanceRequest | undefined {
  const lue = useMaintenanceRequest(id);
  const queryClient = useQueryClient();
  const perdue = lue.data !== undefined && erreurRemplaceLEcran(lue);

  useEffect(() => {
    if (!perdue) return;
    void queryClient.invalidateQueries({ queryKey: maintenanceKeys.all, predicate: (q) => q.queryKey[1] !== 'detail' });
  }, [perdue, queryClient]);

  return !perdue && lue.data?.data?.id === id ? lue.data.data : undefined;
}

/** `POST /api/maintenance-requests`. */
export function useCreateMaintenanceRequest() {
  return useApiMutation<ApiResponse<MaintenanceRequest>, MaintenanceCreateInput>(
    { path: '/api/maintenance-requests', method: 'POST' },
    // TCK-1404 (ADR-0072) — renvoyée après une réponse perdue, l'intervention n'est ouverte qu'une fois.
    { idempotence: true, invalidate: [maintenanceKeys.all] },
  );
}

/**
 * `PATCH /api/maintenance-requests/{id}` — assigner, planifier, chiffrer. Un changement de
 * `assigned_to` passe par `MaintenanceRequestService::assign()` (acceptation remise à zéro).
 */
export function useUpdateMaintenanceRequest(id: number) {
  return useApiMutation<ApiResponse<MaintenanceRequest>, Partial<MaintenanceUpdateInput>>(
    { path: cheminApi`/api/maintenance-requests/${id}`, method: 'PATCH' },
    {
      // L'assignation et la priorité montrent la lecture : elles reviendraient aux anciennes.
      attendreLaRelecture: true,
      invalidate: [maintenanceKeys.all],
    },
  );
}

/** `PUT /api/maintenance-requests/{id}/status` — validated transition. */
export function useTransitionMaintenanceStatus(id: number) {
  return useApiMutation<ApiResponse<MaintenanceRequest>, MaintenanceStatusInput>(
    { path: cheminApi`/api/maintenance-requests/${id}/status`, method: 'PUT' },
    {
      invalidate: [maintenanceKeys.all],
    },
  );
}

/**
 * `PUT /api/maintenance-requests/{id}/complete` — rapport et coût de fin.
 *
 * TCK-2330 (P222.02) — sans les photos : elles partent une à une par `/photos`
 * (`completion_photos`) AVANT cet appel (`MaintenanceCompleteForm`). Dans ce corps, le lot
 * dépassait la borne du proxy (25 Mio) dès 19 photos réduites.
 *
 * Multipart en `POST` + `_method=PUT` : PHP ne lit pas un corps multipart sur `PUT`, et Laravel
 * rejoue la méthode depuis `_method`.
 */
export type MaintenanceCompleteVariables = MaintenanceCompleteInput;

export function useCompleteMaintenanceRequest(id: number) {
  return useApiMutation<ApiResponse<MaintenanceRequest>, MaintenanceCompleteVariables>(
    {
      path: cheminApi`/api/maintenance-requests/${id}/complete`,
      method: 'POST',
      formData: true,
      body: ({ resolution_notes, actual_cost }) => {
        const fd = new FormData();
        fd.append('_method', 'PUT');
        if (resolution_notes) fd.append('resolution_notes', resolution_notes);
        if (actual_cost !== undefined) fd.append('actual_cost', String(actual_cost));
        return fd;
      },
    },
    {
      invalidate: [maintenanceKeys.all],
    },
  );
}

/**
 * TCK-4052 — `scheduled_at` : le créneau que le prestataire propose en acceptant (TCK-2680) ; `expected_scheduled_at` : le
 * passage que l'écran montrait, l'API refuse (409) s'il a changé entre-temps.
 */
export interface AcceptationInput {
  readonly scheduled_at?: string;
  readonly expected_scheduled_at: string | null;
}

/** TCK-592 — le prestataire assigné accepte l'intervention. */
export function useAcceptMaintenance(id: number) {
  return useApiMutation<ApiResponse<MaintenanceRequest>, AcceptationInput>(
    { path: cheminApi`/api/maintenance-requests/${id}/accept`, method: 'POST' },
    { relireSurErreur: true, invalidate: [maintenanceKeys.all] },
  );
}

/** TCK-592 — … ou la refuse, motif à l'appui : elle revient au donneur d'ordre. */
export function useDeclineMaintenance(id: number) {
  return useApiMutation<ApiResponse<MaintenanceRequest>, { reason: string }>(
    { path: cheminApi`/api/maintenance-requests/${id}/decline`, method: 'POST' },
    { relireSurErreur: true, invalidate: [maintenanceKeys.all] },
  );
}

/**
 * TCK-2918 — « Changer le créneau » du demandeur : `POST /api/maintenance-requests/{id}/reschedule-requests`
 * (TCK-2917, ADR-0118 § 3), un à trois instants ISO à venir et un mot. Ne change pas `scheduled_at` :
 * la demande attend la réponse de l'agence (`pending_reschedule_request` au détail).
 */
export interface DemandeDeCreneauInput {
  readonly proposed_slots: readonly string[];
  readonly note?: string;
}

export function useDemanderUnAutreCreneau(id: number) {
  return useApiMutation<ApiResponse<MaintenanceRescheduleRequest>, DemandeDeCreneauInput>(
    { path: cheminApi`/api/maintenance-requests/${id}/reschedule-requests`, method: 'POST' },
    { invalidate: [maintenanceKeys.all] },
  );
}

/** TCK-592 (P10) — « C'est réparé ». */
export function useConfirmMaintenanceResolution(id: number) {
  return useApiMutation<ApiResponse<MaintenanceRequest>, void>(
    { path: cheminApi`/api/maintenance-requests/${id}/confirm-resolution`, method: 'POST' },
    { invalidate: [maintenanceKeys.all] },
  );
}

/** TCK-592 (P10) — « Le problème persiste » : commentaire, photos facultatives. */
export function useContestMaintenanceResolution(id: number) {
  return useApiMutation<
    ApiResponse<MaintenanceRequest>,
    { comment: string; photos?: readonly File[] }
  >(
    {
      path: cheminApi`/api/maintenance-requests/${id}/contest-resolution`,
      method: 'POST',
      formData: true,
      body: ({ comment, photos }) => {
        const fd = new FormData();
        fd.append('comment', comment);
        for (const photo of photos ?? []) fd.append('photos[]', photo);
        return fd;
      },
    },
    { invalidate: [maintenanceKeys.all] },
  );
}

/**
 * TCK-592 — le carnet de l'agence, pour le bloc « Prestataire et créneau » : les collaborations
 * ACTIVES seulement (`filter[collaboration_status]`, défaut de l'API rendu explicite), du métier de
 * la demande quand il est connu.
 */
export function useAssignableProviders(agencyId: number | null, specialty?: string) {
  return useApiQuery<PaginatedResponse<ServiceProviderProfileSummary>>(
    ['maintenance', 'assignable-providers', agencyId ?? 0, specialty ?? ''],
    cheminApi`/api/agencies/${agencyId}/service-providers`,
    {
      params: {
        fields: { service_provider_profiles: [...SERVICE_PROVIDER_PROFILE_FIELDS] },
        include: ['user'],
        filter: {
          collaboration_status: 'active',
          status: 'active',
          assignable: 1, // TCK-3367 — ni compte bloqué, ni supprimé : l'assignation les refuse.
          ...(specialty ? { specialty } : {}),
        },
        sort: '-created_at',
        per_page: 50,
      },
      enabled: agencyId !== null && agencyId > 0,
    },
  );
}

/** P120.03 — un membre du personnel tel que `GET /api/agencies/{id}/members` le rend, nom seul. */
export interface AssignableStaffMember {
  readonly id: number;
  readonly first_name: string | null;
  readonly last_name: string | null;
}

/**
 * P120.03 — le personnel de l'agence, que l'API accepte aussi en `assigned_to` (TCK-592,
 * `ProviderEligibility`). `filter[assignable]=1` ne garde que le personnel joignable : la règle de
 * `PersonnelDeLAgence::estPersonnel()`, celle qui juge la cible. Un appelant sans accès à la liste
 * (403) garde le seul carnet des prestataires.
 */
export function useAssignableStaff(agencyId: number | null) {
  return useApiQuery<PaginatedResponse<AssignableStaffMember>>(
    ['maintenance', 'assignable-staff', agencyId ?? 0],
    cheminApi`/api/agencies/${agencyId}/members`,
    {
      params: {
        fields: { users: ['id', 'first_name', 'last_name'] },
        filter: { assignable: 1 },
        sort: 'first_name',
        per_page: 100,
      },
      enabled: agencyId !== null && agencyId > 0,
    },
  );
}

/**
 * `POST /api/maintenance-requests/{id}/photos` — multipart upload.
 * `collection` selects the medialibrary collection:
 *   - `photos` (default) — initial report imagery
 *   - `completion_photos` — post-resolution evidence (manager-only)
 *
 * The `id` is passed per-call rather than at hook bind time so the same
 * mutation can target requests created within the same form flow.
 */
export interface UploadMaintenancePhotosInput {
  readonly id: number;
  readonly files: readonly File[];
  readonly collection?: 'photos' | 'completion_photos' | 'before_photos';
}

/** TCK-3920 (P336.05) — comme `useUploadInventoryRoomPhotos` : l'appelant relit UNE fois, à la fin de son lot. */
export function useUploadMaintenancePhotos() {
  const queryClient = useQueryClient();
  const relire = () => queryClient.invalidateQueries({ queryKey: maintenanceKeys.all });
  const envoi = useApiMutation<unknown, UploadMaintenancePhotosInput>(
    {
      path: ({ id }) => cheminApi`/api/maintenance-requests/${id}/photos`,
      method: 'POST',
      formData: true,
      body: ({ files, collection }) => {
        const fd = new FormData();
        for (const file of files) fd.append('photos[]', file);
        if (collection) fd.append('collection', collection);
        return fd;
      },
    },
  );
  return { ...envoi, relire };
}

export function useRequestMaintenanceQuote(id: number) {
  return useApiMutation<ApiResponse<MaintenanceRequest>, void>(
    { path: cheminApi`/api/maintenance-requests/${id}/quote/request`, method: 'POST' },
    { invalidate: [maintenanceKeys.all] },
  );
}

/**
 * TCK-592 (P12) — un devis est une liste de lignes : le montant est CALCULÉ par l'API, et
 * `amount` / `currency` y sont refusés (422).
 */
export interface MaintenanceQuoteLineInput {
  readonly label: string;
  readonly kind: MaintenanceQuoteLineKind;
  readonly quantity: number;
  readonly unit_price: number;
}

export interface SubmitMaintenanceQuoteInput {
  readonly lines: readonly MaintenanceQuoteLineInput[];
  readonly valid_until: string;
  readonly estimated_duration_days?: number | null;
  readonly attachments?: readonly File[];
}

export function useSubmitMaintenanceQuote(id: number) {
  return useApiMutation<ApiResponse<MaintenanceRequest>, SubmitMaintenanceQuoteInput>(
    {
      path: cheminApi`/api/maintenance-requests/${id}/quote/submit`,
      method: 'POST',
      formData: true,
      body: (vars) => {
        const fd = new FormData();
        vars.lines.forEach((line, i) => {
          fd.append(`lines[${i}][label]`, line.label);
          fd.append(`lines[${i}][kind]`, line.kind);
          fd.append(`lines[${i}][quantity]`, String(line.quantity));
          fd.append(`lines[${i}][unit_price]`, String(line.unit_price));
        });
        fd.append('valid_until', vars.valid_until);
        if (vars.estimated_duration_days) {
          fd.append('estimated_duration_days', String(vars.estimated_duration_days));
        }
        for (const file of vars.attachments ?? []) fd.append('attachments[]', file);
        return fd;
      },
    },
    { invalidate: [maintenanceKeys.all] },
  );
}

/** P367.02 — la décision dit quel devis a été lu (`quote_version`) ; 409 s'il a été remplacé, et la fiche se relit. */
export function useApproveMaintenanceQuote(id: number) {
  return useApiMutation<ApiResponse<MaintenanceRequest>, { readonly expected_version?: string }>(
    { path: cheminApi`/api/maintenance-requests/${id}/quote/approve`, method: 'POST' },
    { relireSurErreur: true, invalidate: [maintenanceKeys.all] },
  );
}

/** TCK-3712 — la décision se reprend tant que les travaux n'ont pas commencé (`can_reopen_quote`) ; 409 ensuite. */
export function useReopenMaintenanceQuote(id: number) {
  return useApiMutation<ApiResponse<MaintenanceRequest>, void>(
    { path: cheminApi`/api/maintenance-requests/${id}/quote/reopen`, method: 'POST' },
    { invalidate: [maintenanceKeys.all] },
  );
}

export function useRejectMaintenanceQuote(id: number) {
  return useApiMutation<ApiResponse<MaintenanceRequest>, { reason: string; expected_version?: string }>(
    { path: cheminApi`/api/maintenance-requests/${id}/quote/reject`, method: 'POST' },
    { relireSurErreur: true, invalidate: [maintenanceKeys.all] },
  );
}

export function useStartMaintenance(id: number) {
  return useApiMutation<ApiResponse<MaintenanceRequest>, void>(
    { path: cheminApi`/api/maintenance-requests/${id}/start`, method: 'POST' },
    { invalidate: [maintenanceKeys.all] },
  );
}

/**
 * TCK-2786 — `POST /api/maintenance-requests/{id}/owner-reminders` : « Relancer le bailleur ». La
 * relance part par Takussan (notification au bailleur), jamais par son contact. 409 hors
 * `awaiting_owner`, dans les 24 h d'une relance, ou vers un bailleur parti ou suspendu.
 */
export function useRemindMaintenanceOwner(id: number) {
  return useApiMutation<ApiResponse<MaintenanceRequest>, void>(
    { path: cheminApi`/api/maintenance-requests/${id}/owner-reminders`, method: 'POST' },
    { relireSurErreur: true, invalidate: [maintenanceKeys.all] },
  );
}

/** TCK-2786 — une entrée du journal : un code (le libellé est au front), un instant, un acteur réduit. */
export interface EntreeDuJournal {
  readonly id: number | null;
  /** `null` pour l'entrée « avant le journal ». */
  readonly at: string | null;
  /** `created`, `status.<cause>`, `owner_reminded`, `owner_unavailable`, `journal.before`. */
  readonly code: string;
  readonly actor: { readonly id: number; readonly full_name: string } | null;
  readonly from: MaintenanceStatus | null;
  readonly to: MaintenanceStatus | null;
  /** TCK-2917 (ADR-0118 § 1) — le motif, sur la seule entrée d'une annulation (clé absente ailleurs). */
  readonly reason?: string | null;
  /** TCK-3749 — le passage prévu qui tombe avec le prestataire, refusé ou retiré (clé absente ailleurs). */
  readonly previous_scheduled_at?: string;
  /** TCK-2900 (ADR-0113 § 6) — sur la seule entrée `created` : les photos du signalement, lues à la lecture. */
  readonly photos_count?: number;
  /** TCK-2900 (ADR-0113 § 6) — sur la seule entrée `created` : la demande porte une note vocale. */
  readonly has_voice_note?: boolean;
}

/** TCK-2786 — `GET /api/maintenance-requests/{id}/journal`, dans l'ordre où c'est arrivé. */
export function useMaintenanceJournal(id: number, enabled: boolean) {
  return useApiQuery<PaginatedResponse<EntreeDuJournal> & { meta: { starts_with_request?: boolean } }>(
    maintenanceKeys.journal(id),
    cheminApi`/api/maintenance-requests/${id}/journal`,
    { params: { per_page: 100 }, enabled: enabled && id > 0 },
  );
}
