/**
 * Backend contract: see `takussan-api` →
 *   - `App\Models\Enums\MaintenanceStatus|Priority|Category`
 *   - `App\Http\Resources\MaintenanceRequestResource`
 *   - `routes/api/maintenance-requests.php`
 *
 * Column names follow `docs/models-spec.md §21` (spec is source of truth) —
 * `requester_id`, `assigned_to`, `actual_cost`.
 */
import type { AgencySuspension } from '@/types/agency-suspension';
import type { AvecAutresDevises } from '@/lib/format/par-devise';

export type MaintenanceStatus =
  | 'open'
  | 'acknowledged'
  | 'quote_requested'
  | 'quote_submitted'
  | 'awaiting_owner'
  | 'approved'
  | 'rejected'
  | 'assigned'
  | 'in_progress'
  | 'completed'
  | 'closed'
  | 'cancelled';

export type MaintenancePriority = 'low' | 'normal' | 'high' | 'urgent';

export type MaintenanceCategory =
  | 'plumbing'
  | 'electrical'
  | 'structural'
  | 'appliance'
  | 'painting'
  | 'cleaning'
  | 'pest_control'
  | 'locksmith'
  | 'other';

export const MAINTENANCE_STATUSES: readonly MaintenanceStatus[] = [
  'open',
  'acknowledged',
  'quote_requested',
  'quote_submitted',
  'awaiting_owner',
  'approved',
  'rejected',
  'assigned',
  'in_progress',
  'completed',
  'closed',
  'cancelled',
] as const;

/**
 * TCK-1727 (P167.01) — les statuts que comptent les aperçus, pour que leur lien ouvre la liste sur
 * ces seuls statuts. Miroir de l'API : `MaintenanceStateMachine::AWAITING_QUOTE_DECISION`
 * (« Devis à valider ») et `MaintenanceRequest::scopeOpen()`, tout statut hors de
 * `FINISHED_STATUSES` (« Demandes d'intervention en cours »).
 */
export const MAINTENANCE_AWAITING_QUOTE_DECISION: readonly MaintenanceStatus[] = ['quote_submitted', 'awaiting_owner'];
export const MAINTENANCE_FINISHED_STATUSES: readonly MaintenanceStatus[] = ['completed', 'closed', 'cancelled'];
export const MAINTENANCE_OPEN_STATUSES: readonly MaintenanceStatus[] = MAINTENANCE_STATUSES.filter(
  (s) => !MAINTENANCE_FINISHED_STATUSES.includes(s),
);

/** Le lien de la liste des interventions ouverte sur ces statuts (`?status=a,b`, lu par `MaintenanceList`). */
export function maintenanceListHref(statuses: readonly MaintenanceStatus[]): string {
  return statuses.length ? `/app/maintenance?status=${statuses.join(',')}` : '/app/maintenance';
}

/** `?status=a,b` → les statuts connus, dans l'ordre donné, sans doublon. */
export function parseMaintenanceStatuses(raw: string | null | undefined): MaintenanceStatus[] {
  if (!raw) return [];
  const known = new Set<string>(MAINTENANCE_STATUSES);
  return [...new Set(raw.split(',').map((s) => s.trim()))].filter((s): s is MaintenanceStatus => known.has(s));
}

export const MAINTENANCE_PRIORITIES: readonly MaintenancePriority[] = [
  'low',
  'normal',
  'high',
  'urgent',
] as const;

export const MAINTENANCE_CATEGORIES: readonly MaintenanceCategory[] = [
  'plumbing',
  'electrical',
  'structural',
  'appliance',
  'painting',
  'cleaning',
  'pest_control',
  'locksmith',
  'other',
] as const;

/**
 * TCK-592 — la table de transitions recopiée ici est PARTIE : elle proposait au prestataire
 * « Approuver » son propre devis et, après un refus, un bouton qui partait en `PUT …/status` vers
 * une cible que l'API refuse (422 garanti). Chaque action naît désormais de
 * {@link MaintenanceAbilities}, que l'API calcule pour l'utilisateur qui lit la fiche.
 */

export interface MaintenancePropertySummary {
  readonly id: number;
  readonly title: string;
  readonly slug: string | null;
  /** TCK-592 — chargée par la liste (`include=property`) : « Mes interventions » nomme l'agence. */
  readonly agency?: { readonly id: number; readonly name: string; /** P328.07 — celle du coût réel et du plafond de travaux. */ readonly currency?: string | null } | null;
  readonly location?: {
    readonly full?: string | null;
    readonly quarter?: string | null;
    readonly city?: string | null;
    readonly region?: string | null;
    readonly country?: string | null;
  } | null;
}

export interface MaintenanceUserSummary {
  readonly id: number;
  readonly name: string | null;
  readonly email?: string | null;
  readonly username?: string | null;
  /** TCK-2917 (ADR-0118 § 2) — au seul personnel de l'agence du bien, au détail (clé absente sinon). */
  readonly phone?: string | null;
}

/**
 * TCK-592 — ce que CET utilisateur peut faire sur CETTE demande, calculé par l'API
 * (`MaintenanceRequestResource::abilitiesBlock`). Rendu sur la fiche seulement.
 */
export interface MaintenanceAbilities {
  readonly can_manage_quotes: boolean;
  readonly can_request_quote: boolean;
  readonly can_decide_quote: boolean;
  /** TCK-4059 — faux sur un devis expiré : il se refuse encore, il ne s'approuve plus. */
  readonly can_approve_quote?: boolean;
  /** TCK-3712 — la décision du devis se reprend : travaux non commencés, par qui pouvait la prendre. */
  readonly can_reopen_quote?: boolean;
  readonly can_view_quote_pdf: boolean;
  readonly can_submit_quote: boolean;
  readonly can_accept: boolean;
  readonly can_decline: boolean;
  readonly can_assign: boolean;
  readonly can_complete: boolean;
  readonly can_upload_before_photos: boolean;
  readonly can_confirm_resolution: boolean;
  readonly can_contest_resolution: boolean;
  /** TCK-2786 — « Relancer le bailleur » : le personnel de l'agence, en `awaiting_owner`, une fois par 24 h. */
  readonly can_remind_owner?: boolean;
  /** TCK-2786 — le journal de la demande : le personnel de l'agence du bien et le super-admin. */
  readonly can_view_journal?: boolean;
  /** TCK-2917 — « Changer le créneau » : le demandeur au bail en cours, demande ni close ni rendue. */
  readonly can_request_reschedule?: boolean;
  /** TCK-4052 — poser le créneau : le donneur d'ordre, et le prestataire qui a accepté. */
  readonly can_set_schedule?: boolean;
  /** Les seules cibles de `PUT …/status` que cet utilisateur peut demander. */
  readonly transitions: readonly MaintenanceStatus[];
}

export interface MaintenanceMediaItem {
  readonly id: number;
  readonly name: string;
  readonly mime_type: string | null;
  readonly size: number | null;
  /** URL d'API signée : elle se télécharge sans jeton, et expire. */
  readonly url: string;
  /** TCK-2088 — URL signée de la vignette, l'original pour un devis ou tant que la file ne l'a pas produite. */
  readonly thumbnail_url?: string;
  readonly created_at: string | null;
}

export interface MaintenanceMedia {
  readonly photos: readonly MaintenanceMediaItem[];
  readonly before_photos: readonly MaintenanceMediaItem[];
  readonly completion_photos: readonly MaintenanceMediaItem[];
  /** Absent pour le demandeur qui n'est que demandeur. */
  readonly quotes?: readonly MaintenanceMediaItem[];
  /** TCK-2900 (ADR-0113) — la note vocale du signalement, aux lecteurs des `photos` ; `null` sans note. */
  readonly voice_note?: MaintenanceVoiceNote | null;
}

/** TCK-2900 (ADR-0113 § 4) — `media.voice_note` : URL d'API signée, durée déclarée en secondes. */
export interface MaintenanceVoiceNote {
  readonly id: number;
  readonly url: string;
  readonly duration: number | null;
  readonly mime_type: string | null;
}

/** Le kit d'accès : au prestataire assigné, après acceptation, tant que rien n'est clos. */
export interface MaintenanceAccess {
  readonly street: string | null;
  readonly quarter: string | null;
  readonly city: string | null;
  readonly latitude: number | null;
  readonly longitude: number | null;
  readonly requester_phone: string | null;
  readonly instructions: string | null;
}

export type MaintenanceQuoteLineKind = 'labour' | 'supply';

export interface MaintenanceQuoteLine {
  readonly label: string;
  readonly kind: MaintenanceQuoteLineKind;
  /** Chaînes décimales : le montant est calculé côté serveur, en `bcmath`. */
  readonly quantity: string;
  readonly unit_price: string;
  readonly total: string;
}

export interface MaintenanceRequest {
  readonly id: number;
  readonly property_id: number;
  readonly lease_id: number | null;
  readonly requester_id: number;
  readonly assigned_to: number | null;
  readonly title: string;
  readonly description: string;
  readonly category: MaintenanceCategory;
  readonly priority: MaintenancePriority;
  readonly status: MaintenanceStatus;
  readonly estimated_cost: number | null;
  readonly actual_cost: number | null;
  readonly quote_amount: number | null;
  readonly quote_currency: string | null;
  readonly quote_submitted_at: string | null;
  readonly quote_decision_at: string | null;
  readonly quote_decision_by_id: number | null;
  readonly quote_rejection_reason: string | null;
  readonly quote_lines?: readonly MaintenanceQuoteLine[] | null;
  /** P367.02 — l'empreinte du devis lu, renvoyée avec la décision (`expected_version`). */
  readonly quote_version?: string | null;
  readonly quote_valid_until?: string | null;
  readonly quote_estimated_duration_days?: number | null;
  readonly accepted_at?: string | null;
  /** TCK-2786 — la dernière relance du bailleur, au donneur d'ordre seul (clé absente sinon). */
  readonly owner_reminded_at?: string | null;
  readonly access_instructions?: string | null;
  readonly scheduled_at: string | null;
  readonly started_at: string | null;
  readonly completed_at: string | null;
  /** Le jour de la clôture d'office ; nul hors de `completed`, et tant que l'agence est suspendue (TCK-3611). */
  readonly auto_close_at?: string | null;
  readonly resolution_notes: string | null;
  readonly property?: MaintenancePropertySummary | null;
  readonly requester?: MaintenanceUserSummary | null;
  readonly assignee?: MaintenanceUserSummary | null;
  readonly quote_decision_by?: MaintenanceUserSummary | null;
  readonly created_at: string;
  /** TCK-2900 — la demande porte une note vocale (liste et détail ; le fichier est dans `media`). */
  readonly has_voice_note?: boolean;
  readonly abilities?: MaintenanceAbilities;
  /** TCK-3617 — l'agence du bien est suspendue, dit au tiers. */
  readonly agency_suspension?: AgencySuspension | null;
  readonly media?: MaintenanceMedia;
  readonly access?: MaintenanceAccess;
  /** Le fil de l'intervention, si l'utilisateur y participe (« Discuter »). */
  readonly conversation_id?: number | null;
  /** TCK-2917 (ADR-0118 § 1) — le motif de qui a annulé, à tout lecteur. */
  readonly cancellation_reason?: string | null;
  /** TCK-2917 (ADR-0118 § 3) — la demande de créneau en attente du demandeur (au détail). */
  readonly pending_reschedule_request?: MaintenanceRescheduleRequest | null;
  /** TCK-2917 (ADR-0118 § 5) — la médiane de prise en charge de l'agence, en minutes (au détail ; `null` sous 5 demandes). */
  readonly maintenance_response_minutes?: number | null;
  /**
   * TCK-2919 (ADR-0120 § 3) — les devis consultés et non retenus, aux seuls donneurs d'ordre (bailleur
   * du bien, personnel de l'agence), au détail. Clé ABSENTE pour le prestataire et le demandeur.
   */
  readonly quote_alternatives?: readonly MaintenanceQuoteAlternative[];
  /**
   * P305.05 (TCK-3593) — les prestataires invités pour CETTE demande, au personnel qui la gère, au détail ; vide dès
   * qu'elle est prise. Clé ABSENTE pour le locataire, le bailleur et tout prestataire.
   */
  readonly invited_providers?: readonly InviteDeLaDemande[];
}

/** Un invité de la demande : `sent`, l'invitation attend ; `accepted`, il a rejoint sans répondre. `respond_by` est indicatif. */
export interface InviteDeLaDemande {
  readonly id: number;
  readonly name: string | null;
  readonly state: 'sent' | 'accepted';
  readonly invited_at: string | null;
  readonly respond_by: string | null;
}

/** TCK-2919 — un devis concurrent consulté par l'agence (`quote_alternatives[]`, ADR-0120 § 3). */
export interface MaintenanceQuoteAlternative {
  readonly id: number;
  readonly provider_id: number | null;
  readonly provider_name: string | null;
  readonly amount: number;
  readonly currency: string;
  readonly file: { readonly id: number; readonly name: string; readonly mime_type: string | null; readonly url: string } | null;
  readonly created_at: string | null;
}

/** TCK-2917 — `POST /api/maintenance-requests/{id}/reschedule-requests`, rendue au détail. */
export interface MaintenanceRescheduleRequest {
  readonly id: number;
  readonly proposed_slots: readonly string[];
  readonly note: string | null;
  readonly requested_at: string | null;
}

/** TCK-2919 — `GET /api/owner/maintenance-summary` (ADR-0120 § 4), un bien de `by_property`. */
export interface BilanDUnBien extends AvecAutresDevises<'charged_amount'> {
  readonly property: { readonly id: number; readonly title: string | null };
  readonly total: number;
  readonly closed: number;
  readonly charged_amount: number;
}

/**
 * TCK-2919 — le bilan « Depuis janvier » du bailleur : les interventions signalées depuis `since`
 * (hors annulées), les closes, et ce qui lui a été imputé (factures refacturables validées ou payées).
 */
export interface BilanDesInterventionsDuBailleur extends AvecAutresDevises<'charged_amount'> {
  readonly since: string;
  readonly total: number;
  readonly closed: number;
  readonly charged_amount: number;
  readonly currency: string;
  readonly by_property: readonly BilanDUnBien[];
}
