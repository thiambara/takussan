import { apiRequest, buildQueryString } from '@/lib/api';
import type {
  ApiResponse,
  PaginatedResponse,
  SpatieQueryParams,
} from '@/types/api';
import { cheminApi, requete } from '@/lib/chemin-api';
import type { AvecAutresDevises } from '@/lib/format/par-devise';

/**
 * TCK-256 — owners query layer.
 *
 * All reads obey the spatie/laravel-query-builder conventions:
 *  - sparse fieldsets via `fields[owner_profiles]=...`
 *  - `include=user` so the listing can show the email/name without a
 *    second round-trip
 *  - `filter[agency_id]=...` (the backend index endpoint is agency-aware)
 *
 * Mutations target the per-role endpoint introduced by this ticket
 * (`POST /api/agencies/{id}/owners/invite`) plus the generic invitation
 * lifecycle endpoints (`POST /api/invitations/{id}/{revoke|resend}`)
 * already shipped in TCK-249.
 */

/**
 * TCK-601 (ADR-0044 §1) — `rib`, `tax_id` et `id_document_number` ne figurent PAS ici et ne
 * peuvent plus y figurer : l'API refuse de les servir par `fields[owner_profiles]` (400). Chaque
 * ligne porte à la place leurs MASQUES (`*_masked`), calculés côté serveur quelle que soit la
 * liste demandée. La valeur complète ne sort que par {@link fetchOwnerSensitive}.
 */
export const OWNER_PROFILE_FIELDS = [
  'id',
  'user_id',
  'agency_id',
  'status',
  'metadata',
  'created_at',
] as const;

export type OwnerProfileStatus =
  | 'draft'
  | 'active'
  | 'inactive'
  | 'blocked';

export type OwnerProfileSummary = {
  readonly id: number;
  readonly user_id: number | null;
  readonly agency_id: number;
  readonly status: OwnerProfileStatus;
  readonly metadata: {
    readonly email?: string;
    readonly first_name?: string;
    readonly last_name?: string;
    readonly phone?: string | null;
    readonly owner_type?: 'individual' | 'company';
    readonly company_name?: string | null;
  } | null;
  readonly created_at: string | null;
  /** TCK-601 — masques rendus par l'API (`SN•• •••• ••34`, `•••• 4567`), jamais la valeur. */
  readonly rib_masked?: string | null;
  readonly tax_id_masked?: string | null;
  readonly id_document_number_masked?: string | null;
  /** TCK-956 (ADR-0070) — `••••` si un revenu est saisi ; aucun chiffre ne sort. */
  readonly monthly_income_masked?: string | null;
  /**
   * P237.01 (TCK-2371) — l'invitation `sent` du brouillon, émise par l'agence du profil (`null`
   * sans elle). Rendue sur chaque ligne quelle que soit la liste `fields[]` demandée : la relance
   * et la révocation partent par elle.
   */
  readonly pending_invitation_id?: number | null;
  /** TCK-2641 — le dernier envoi de cette invitation (création ou relance) ; `null` sans elle. */
  readonly pending_invitation_sent_at?: string | null;
  /**
   * TCK-2640 — les chiffres de la ligne, calculés par l'API quelle que soit la liste `fields[]` :
   * biens (non supprimés, non archivés) et biens occupés (bail en cours), le contact (celui du
   * compte, sinon celui de l'invitation), le reste à verser et (TCK-2641) l'encaissé du mois
   * courant, lus au relevé servi, et le dernier versement. Les trois chiffres d'argent sont `null`
   * pour qui ne lit pas le relevé (`payouts.create`) et pour un brouillon d'invitation.
   */
  readonly properties_count?: number;
  readonly occupied_properties_count?: number;
  readonly contact_phone?: string | null;
  readonly contact_email?: string | null;
  readonly remaining_to_pay?: number | null;
  readonly collected_this_month?: number | null;
  /** P328.03 — la devise de ces deux montants, celle de l'agence ; `null` pour qui ne lit pas le relevé. */
  readonly currency?: string | null;
  /** P268.01 — les deux montants dans les autres devises que celle de l'agence. */
  readonly other_currencies?: AvecAutresDevises<'remaining_to_pay' | 'collected_this_month'>['other_currencies'];
  readonly last_payout_at?: string | null;
  readonly user?: {
    readonly id: number;
    readonly first_name: string;
    readonly last_name: string;
    readonly email: string;
  } | null;
};

/**
 * TCK-1323 (P117.05) — la raison sociale d'un bailleur société (`metadata.company_name`, exigée à
 * l'invitation), `null` pour un particulier. P234.06 (TCK-2315) : lue par le carnet et par le
 * dialogue de reversement.
 */
export function raisonSocialeDe(owner: OwnerProfileSummary): string | null {
  const meta = owner.metadata ?? null;
  if (meta?.owner_type !== 'company') return null;
  const raison = meta.company_name?.trim();
  return raison ? raison : null;
}

export type InviteOwnerPayload = {
  readonly email: string;
  readonly first_name: string;
  readonly last_name: string;
  readonly phone?: string | null;
  readonly owner_type: 'individual' | 'company';
  readonly company_name?: string | null;
};

export type InvitationSummary = {
  readonly id: number;
  readonly email: string;
  readonly role: string;
  readonly status: 'sent' | 'accepted' | 'revoked' | 'expired';
  readonly agency_id: number | null;
  readonly invitable_type: string | null;
  readonly invitable_id: number | null;
  readonly expires_at: string | null;
};

export interface FetchOwnersParams {
  readonly agencyId: number;
  readonly page?: number;
  readonly perPage?: number;
  readonly sort?: string;
  readonly status?: OwnerProfileStatus;
  readonly search?: string;
  /** TCK-2640 — `filter[has_remaining]=1` : un reste à verser non nul ce mois-ci. */
  readonly hasRemaining?: boolean;
}

function buildParams({
  agencyId,
  page,
  perPage,
  sort,
  status,
  search,
  hasRemaining,
}: FetchOwnersParams): SpatieQueryParams {
  const filter: Record<string, string | number> = { agency_id: agencyId };
  if (status) filter.status = status;
  if (search) filter.search = search;
  if (hasRemaining) filter.has_remaining = 1;

  return {
    fields: { owner_profiles: OWNER_PROFILE_FIELDS },
    include: ['user'],
    filter,
    sort: sort ?? '-created_at',
    page: page ?? 1,
    per_page: perPage ?? 20,
  };
}

/**
 * TCK-2641 (décision 4a) — `meta.summary` de `GET /api/owners` : le carnet entier de l'agence filtrée,
 * que ni la recherche, ni une vue, ni la page ne changent. `owners` compte les bailleurs (hors
 * brouillon), `invitations` les brouillons, `properties` leurs biens. Le reste à verser (somme des
 * restes positifs du mois courant) et le nombre de bailleurs qui en ont un sont `null` pour qui ne
 * lit pas le relevé (`payouts.create`). Le résumé entier est `null` pour le super-admin qui ne filtre
 * pas une agence.
 */
export interface ResumeDuCarnet {
  readonly owners: number;
  readonly properties: number;
  readonly remaining_to_pay: number | null;
  /** P328.03 — la devise de `remaining_to_pay`, celle de l'agence ; `null` avec lui. */
  readonly currency?: string | null;
  readonly other_currencies?: AvecAutresDevises<'remaining_to_pay'>['other_currencies'];
  readonly with_remaining: number | null;
  readonly invitations: number;
}

export type PageDuCarnet = PaginatedResponse<OwnerProfileSummary> & {
  readonly meta: PaginatedResponse<OwnerProfileSummary>['meta'] & { readonly summary?: ResumeDuCarnet | null };
};

export async function fetchOwners(
  token: string,
  params: FetchOwnersParams,
): Promise<PageDuCarnet> {
  const qs = buildQueryString(buildParams(params));
  return apiRequest<PageDuCarnet>(
    cheminApi`/api/owners${requete(qs)}`,
    { token },
  );
}

/**
 * TCK-601 — les identifiants complets d'un bailleur (`GET /api/owners/{id}/sensitive`).
 *
 * Réservé à l'admin de l'agence du profil (403 pour un agent), exige une preuve récente de second
 * facteur (403 `two_factor_step_up_required`, que l'appelant confie à la garde de TCK-589), et
 * chaque appel est JOURNALISÉ côté serveur. ⚠ Ne pas le brancher sur une requête React Query :
 * la valeur ne doit vivre que le temps de l'affichage, jamais dans un cache partagé ni persisté.
 */
export type OwnerSensitiveData = {
  readonly id: number;
  readonly rib: string | null;
  readonly tax_id: string | null;
  readonly id_document_type: string | null;
  readonly id_document_number: string | null;
  /** TCK-956 — le revenu mensuel en clair, en nombre. */
  readonly monthly_income: number | null;
};

export async function fetchOwnerSensitive(
  token: string,
  ownerProfileId: number,
): Promise<ApiResponse<OwnerSensitiveData>> {
  return apiRequest<ApiResponse<OwnerSensitiveData>>(
    cheminApi`/api/owners/${ownerProfileId}/sensitive`,
    { token },
  );
}

/**
 * TCK-2640 / TCK-2641 — la fiche d'un bailleur (`GET /api/owners/{id}?period=YYYY-MM`), réservée à
 * l'admin de l'agence du profil (`OwnerProfilePolicy::viewDetail` : 403 à l'agent, 404 hors de
 * l'agence). Les chiffres du mois sont ceux du relevé servi (`OwnerStatementSnapshots::served()`),
 * jamais recalculés ; `figures` est `null` pour un brouillon d'invitation.
 */
export interface OwnerMonthFigures {
  readonly period: string;
  readonly currency: string | null;
  readonly collected: number;
  readonly commission: number;
  readonly fees: number;
  readonly net: number;
  readonly paid_out: number;
  /** TCK-2909 / TCK-2910 — les encaissements du mois (lignes de loyer et d'acompte du relevé, pénalités exclues). */
  readonly collections_count?: number;
  readonly remaining_to_pay: number;
  readonly from_snapshot: boolean;
  readonly other_currencies?: AvecAutresDevises<'collected' | 'commission' | 'fees' | 'net' | 'paid_out' | 'remaining_to_pay'>['other_currencies'];
}

/**
 * TCK-2760 (décision 4 (a), ADR-0100 amendée) — le solde cumulé au jour : ce qui reste à verser au
 * bailleur, toutes périodes confondues, arrêté à `as_of` (date de Dakar). Il ne dépend pas de `period`,
 * et peut être négatif (trop versé). `null` pour qui ne lit pas le relevé.
 */
export interface OwnerBalance extends AvecAutresDevises<'remaining_to_pay'> {
  readonly remaining_to_pay: number;
  readonly as_of: string;
}

/**
 * TCK-2909 / TCK-2910 — les termes du mandat de gestion, écrits par `PATCH /api/owners/{id}` sous
 * `owners.update` : dates, moyen (`PaymentMethod` de l'API) et jour de versement (« avant le N du mois »,
 * 1 à 28), référent (`is_active` faux quand il n'est plus du personnel actif de l'agence).
 */
export interface OwnerMandate {
  readonly starts_on: string | null;
  readonly ends_on: string | null;
  readonly payout_method: string | null;
  readonly payout_day: number | null;
  /** TCK-3865 — le jour qui s'applique : celui du mandat, sinon celui de l'agence. `payout_day` reste la valeur propre au mandat. */
  readonly payout_rule?: { readonly day: number | null; readonly source: 'mandate' | 'agency' | null };
  readonly referent: {
    readonly id: number;
    readonly first_name: string | null;
    readonly last_name: string | null;
    readonly is_active: boolean;
  } | null;
}

/** TCK-2909 / TCK-2910 — la pièce « mandat de gestion signé » : la taille, pas les pages (aucun comptage côté serveur). */
export interface OwnerMandateDocument {
  readonly id: number;
  readonly name: string;
  readonly created_at: string | null;
  readonly file_size: number | null;
  readonly mime_type: string | null;
  readonly download_path: string;
}

export interface OwnerProfileDetail {
  readonly id: number;
  readonly user_id: number | null;
  readonly agency_id: number;
  readonly status: OwnerProfileStatus;
  readonly joined_at: string | null;
  /** TCK-2753 (ADR-0108 § 7) — la date du départ de l'agence ; `null` tant qu'il n'est pas parti. */
  readonly departed_at?: string | null;
  readonly owner_type: 'individual' | 'company';
  readonly company_name: string | null;
  readonly contact: {
    readonly first_name: string | null;
    readonly last_name: string | null;
    readonly full_name: string | null;
    readonly email: string | null;
    readonly phone: string | null;
    /** TCK-2909 / TCK-2910 — la dernière adresse du compte, lisible ; `null` sans compte ni adresse. */
    readonly address?: string | null;
  };
  readonly pending_invitation_id: number | null;
  readonly properties_count: number;
  readonly occupied_properties_count: number;
  readonly figures: OwnerMonthFigures | null;
  /** TCK-2760 — le reste à verser de la fiche ; `figures.remaining_to_pay` n'est que l'écart du mois. */
  readonly balance: OwnerBalance | null;
  readonly last_payout: {
    readonly id: number;
    readonly processed_at: string | null;
    readonly net_amount: number;
    readonly payment_method: string | null;
  } | null;
  readonly next_payout: unknown;
  /** P328.07 — la devise de l'agence, celle du plafond ; `figures` peut manquer. */
  readonly currency?: string | null;
  readonly works_approval_threshold: number | null;
  /** TCK-2909 / TCK-2910 — les termes du mandat (dates en jours calendaires `Y-m-d`). */
  readonly mandate?: OwnerMandate;
  /** TCK-2909 / TCK-2910 — la dernière pièce « mandat de gestion » déposée sur le profil ; `null` sans elle. */
  readonly mandate_document?: OwnerMandateDocument | null;
  readonly agency_commission_rate: number | null;
  /** TCK-3867 — l'appelant écrit le taux de l'agence : la fiche mène au réglage quand il manque. */
  readonly can_edit_commission_rate?: boolean;
  /** TCK-3954 — le geste d'accès offert (suspendre, réactiver) prend aussi son accès à l'équipe. */
  readonly suspension_includes_staff_access?: boolean;
  readonly lease_commission_rates: readonly number[];
  /** TCK-2641 — les masques seulement (ADR-0044 § 1) ; la valeur passe par {@link fetchOwnerSensitive}. */
  readonly rib_masked: string | null;
  readonly tax_id_masked: string | null;
  readonly id_document_number_masked: string | null;
}

export async function fetchOwner(
  token: string,
  ownerProfileId: number,
  period?: string,
): Promise<ApiResponse<OwnerProfileDetail>> {
  const qs = period ? buildQueryString({ extra: { period } }) : '';
  return apiRequest<ApiResponse<OwnerProfileDetail>>(
    cheminApi`/api/owners/${ownerProfileId}${requete(qs)}`,
    { token },
  );
}

/**
 * TCK-2910 — les réglages du mandat (`PATCH /api/owners/{id}`, `owners.update`) : le plafond de travaux
 * (TCK-2640 : un montant ≥ 0 en XOF, ou `null` — aucun accord exigé) et les termes du mandat (TCK-2909). Seules les
 * clés ENVOYÉES s'écrivent, `null` retire une valeur. L'appelant n'envoie que ce qui a changé ; un corps
 * vide serait un 422 (il ne vaut pas « tout retirer »).
 */
export interface ReglagesDuMandatPayload {
  readonly works_approval_threshold?: number | null;
  readonly mandate_starts_on?: string | null;
  readonly mandate_ends_on?: string | null;
  readonly payout_method?: string | null;
  readonly payout_day?: number | null;
  readonly referent_agent_id?: number | null;
}

export async function updateOwnerMandate(
  token: string,
  ownerProfileId: number,
  reglages: ReglagesDuMandatPayload,
): Promise<ApiResponse<OwnerProfileDetail>> {
  return apiRequest<ApiResponse<OwnerProfileDetail>>(
    cheminApi`/api/owners/${ownerProfileId}`,
    { token, method: 'PATCH', body: reglages },
  );
}

export async function inviteOwner(
  token: string,
  agencyId: number,
  payload: InviteOwnerPayload,
): Promise<ApiResponse<InvitationSummary>> {
  return apiRequest<ApiResponse<InvitationSummary>>(
    cheminApi`/api/agencies/${agencyId}/owners/invite`,
    { token, method: 'POST', body: payload },
  );
}

export async function resendInvitation(
  token: string,
  invitationId: number,
): Promise<ApiResponse<InvitationSummary>> {
  return apiRequest<ApiResponse<InvitationSummary>>(
    cheminApi`/api/invitations/${invitationId}/resend`,
    { token, method: 'POST' },
  );
}

export async function revokeInvitation(
  token: string,
  invitationId: number,
): Promise<ApiResponse<InvitationSummary>> {
  return apiRequest<ApiResponse<InvitationSummary>>(
    cheminApi`/api/invitations/${invitationId}/revoke`,
    { token, method: 'POST' },
  );
}
