import { apiRequest, buildQueryString } from '@/lib/api';
import type {
  ApiResponse,
  PaginatedResponse,
  SpatieQueryParams,
} from '@/types/api';
import { cheminApi, requete } from '@/lib/chemin-api';

/**
 * TCK-260 — service providers (carnet) query layer.
 *
 * All reads obey the spatie/laravel-query-builder conventions:
 *  - sparse fieldsets via `fields[service_provider_profiles]=...`
 *  - `include=user` so the listing shows the email/name without a
 *    second round-trip
 *  - listing endpoint is per-agency (`/api/agencies/{id}/service-providers`)
 *
 * Mutations target the per-agency invitation endpoint introduced by this
 * ticket plus the generic invitation lifecycle endpoints
 * (`POST /api/invitations/{id}/{revoke|resend}`) shipped in TCK-249.
 */

export const SERVICE_PROVIDER_PROFILE_FIELDS = [
  'id',
  'user_id',
  'status',
  'specialties',
  'service_areas',
  'metadata',
  'created_at',
] as const;

export type ServiceProviderProfileStatus =
  | 'draft'
  | 'active'
  | 'inactive'
  | 'suspended';

export type ServiceProviderProfileSummary = {
  /**
   * TCK-2834 — nul sur une ligne d'invitation seule (`pending_invitation_only`) : l'invitation d'un
   * prestataire déjà inscrit ailleurs ne porte pas l'identifiant de son profil.
   */
  readonly id: number | null;
  readonly user_id: number | null;
  readonly status: ServiceProviderProfileStatus;
  readonly specialties: readonly string[] | null;
  readonly service_areas: readonly string[] | null;
  readonly metadata: {
    readonly email?: string;
    readonly first_name?: string;
    readonly last_name?: string;
    readonly phone?: string | null;
    readonly trades?: readonly string[];
    readonly intervention_zones?: readonly string[];
  } | null;
  readonly created_at: string | null;
  /**
   * TCK-1325 (P117.06) — une pièce d'assurance vivante existe (non supprimée, non expirée, fichier
   * présent). Calculé par l'API (`withExists`), jamais recopié en `metadata`.
   */
  readonly insured?: boolean;
  /**
   * P237.01 (TCK-2371) — l'invitation `sent` du brouillon par l'agence du carnet (`null` sans elle).
   * La relance et la révocation partent par elle.
   */
  readonly pending_invitation_id?: number | null;
  /**
   * TCK-2834 — la ligne est une invitation à un prestataire déjà inscrit dans une autre agence,
   * construite par l'API depuis l'invitation seule (`status: 'draft'`) : rien de son profil n'y figure.
   */
  readonly pending_invitation_only?: boolean;
  readonly user?: {
    readonly id: number;
    readonly first_name: string;
    readonly last_name: string;
    readonly email: string;
  } | null;
  /**
   * TCK-2652 — le téléphone joignable (compte, sinon invitation), servi hors de `fields` comme les
   * agrégats ci-dessous ; la note moyenne et le nombre des seuls avis approuvés (TCK-597) ; les
   * interventions réalisées pour CETTE agence.
   */
  readonly phone?: string | null;
  readonly average_rating?: number | string | null;
  readonly reviews_count?: number;
  readonly completed_interventions_count?: number;
  /**
   * TCK-2772 — le délai de réponse médian, en minutes, sur les interventions de l'agence du carnet
   * (assignation → acceptation, lue au journal de l'intervention) ; `null` sans aucune mesure.
   */
  readonly response_delay_minutes?: number | null;
  /** TCK-2917 (ADR-0118 § 4) — les interventions de l'agence dont le créneau est passé sans clôture. */
  readonly overdue_slots_count?: number;
};

/** TCK-2772 — la liste porte en `meta.zones` les zones du carnet entier de l'agence, triées. */
export type ServiceProvidersPage = PaginatedResponse<ServiceProviderProfileSummary> & {
  readonly meta: PaginatedResponse<ServiceProviderProfileSummary>['meta'] & {
    readonly zones?: readonly string[];
    /** TCK-2917 (ADR-0118 § 4) — les pastilles de métier : profils du carnet entier par métier. */
    readonly trade_counts?: Readonly<Record<string, number>>;
    /** TCK-4052 — les prestataires que l'agence a mis en pause, hors du carnet par défaut. */
    readonly paused_count?: number;
  };
};

export type InviteServiceProviderPayload = {
  readonly email: string;
  readonly first_name: string;
  readonly last_name: string;
  readonly phone?: string | null;
  readonly trades?: readonly string[];
  readonly intervention_zones?: readonly string[];
  readonly metadata?: {
    readonly from_maintenance_request_id?: number;
  };
};

export type ServiceProviderInvitationSummary = {
  readonly id: number;
  readonly email: string;
  readonly role: string;
  readonly status: 'sent' | 'accepted' | 'revoked' | 'expired';
  readonly agency_id: number | null;
  readonly invitable_type: string | null;
  readonly invitable_id: number | null;
  readonly expires_at: string | null;
};

export type InviteServiceProviderResponse = ApiResponse<ServiceProviderInvitationSummary> & {
  readonly meta?: {
    readonly existing_sp_other_agency: boolean;
    readonly existing_sp_same_agency: boolean;
    readonly service_provider_profile_id: number;
    /** P234.05 (TCK-2280) — les métiers du profil, ceux sous lesquels le prestataire apparaîtra. */
    readonly retained_trades?: readonly string[];
  };
};

export interface FetchServiceProvidersParams {
  readonly agencyId: number;
  readonly page?: number;
  readonly perPage?: number;
  readonly sort?: string;
  readonly status?: ServiceProviderProfileStatus;
  readonly search?: string;
  /** TCK-4052 — les seuls prestataires en pause (`filter[collaboration_status]`), sans les invitations en attente. */
  readonly enPause?: boolean;
  /** TCK-2653 — `filter[specialty]` : le carnet d'un métier (TCK-592). */
  readonly specialty?: string;
  /** TCK-2772 — `filter[zone]` : une zone servie par `meta.zones`, comparée exactement. */
  readonly zone?: string;
}

function buildParams({
  page,
  perPage,
  sort,
  status,
  search,
  specialty,
  zone,
  enPause,
}: FetchServiceProvidersParams): SpatieQueryParams {
  const filter: Record<string, string | number> = {};
  if (status) filter.status = status;
  if (search) filter.search = search;
  if (specialty) filter.specialty = specialty;
  if (zone) filter.zone = zone;
  if (enPause) {
    filter.collaboration_status = 'paused';
    filter.status = 'active';
  }

  return {
    fields: { service_provider_profiles: SERVICE_PROVIDER_PROFILE_FIELDS },
    include: ['user'],
    filter,
    sort: sort ?? '-created_at',
    page: page ?? 1,
    per_page: perPage ?? 20,
  };
}

export async function fetchServiceProviders(
  token: string,
  params: FetchServiceProvidersParams,
): Promise<ServiceProvidersPage> {
  const qs = buildQueryString(buildParams(params));
  return apiRequest<ServiceProvidersPage>(
    cheminApi`/api/agencies/${params.agencyId}/service-providers${requete(qs)}`,
    { token },
  );
}

export async function inviteServiceProvider(
  token: string,
  agencyId: number,
  payload: InviteServiceProviderPayload,
): Promise<InviteServiceProviderResponse> {
  return apiRequest<InviteServiceProviderResponse>(
    cheminApi`/api/agencies/${agencyId}/service-providers/invite`,
    { token, method: 'POST', body: payload },
  );
}

export async function resendInvitation(
  token: string,
  invitationId: number,
): Promise<ApiResponse<ServiceProviderInvitationSummary>> {
  return apiRequest<ApiResponse<ServiceProviderInvitationSummary>>(
    cheminApi`/api/invitations/${invitationId}/resend`,
    { token, method: 'POST' },
  );
}

export async function revokeInvitation(
  token: string,
  invitationId: number,
): Promise<ApiResponse<ServiceProviderInvitationSummary>> {
  return apiRequest<ApiResponse<ServiceProviderInvitationSummary>>(
    cheminApi`/api/invitations/${invitationId}/revoke`,
    { token, method: 'POST' },
  );
}
