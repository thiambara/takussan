import { appelBff } from '@/lib/bff';
import { cheminApi } from '@/lib/chemin-api';

/**
 * TCK-3059 — **les conversations signalées, par fil** (`GET /api/admin/conversation-reports`, TCK-3051) et la décision
 * sur un fil (`POST …/conversations/{id}/handle`). La forme est celle de `App\Services\Admin\ConversationReportThreads`,
 * recopiée ici telle quelle.
 *
 * ⚠️ **Jamais le contenu des messages** (ADR-0142 § 5, ADR-0114 § 2 amendé) : l'API ne rend ni `messages`, ni
 * `last_message_preview`, ni le titre du fil — et ce module n'appelle AUCUNE route de messagerie (`/api/conversations/*`).
 * Toute personne y est `{ id, name }` (nom sans coordonnées). Route au seul `super_admin` (aucun geste déclaré).
 *
 * `fields[]` est inerte sur cette route (le présentateur assemble la forme à la main) : la requête ne porte que les
 * filtres, le tri et la page.
 */

export const MOTIFS_DE_SIGNALEMENT = ['spam', 'harassment', 'fraud', 'inappropriate', 'other'] as const;
export type MotifDeSignalement = (typeof MOTIFS_DE_SIGNALEMENT)[number];

export const ISSUES_DU_FIL = ['dismissed', 'account_blocked', 'property_withdrawn', 'agency_notified'] as const;
export type IssueDuFil = (typeof ISSUES_DU_FIL)[number];

export const ETATS_DU_FIL = ['open', 'handled'] as const;
export type EtatDuFil = (typeof ETATS_DU_FIL)[number];

/** Les rôles CODÉS d'un participant (`ConversationParticipantRoles`). */
export type RoleDuParticipant = 'service_provider' | 'tenant' | 'owner' | 'agency_admin' | 'agent' | 'client' | 'other';

export interface PersonneDuFil {
  readonly id: number;
  readonly name: string;
}

export interface ParticipantDuFil extends PersonneDuFil {
  readonly role: RoleDuParticipant | string;
  /** L'agence nommée d'un membre du personnel (`agent`, `agency_admin`). */
  readonly agency_name: string | null;
}

export interface SignalementDuFil {
  readonly id: number;
  readonly reporter: PersonneDuFil | null;
  readonly reason: MotifDeSignalement | string;
  readonly comment: string | null;
  readonly created_at: string | null;
  readonly handled_at: string | null;
  readonly outcome: IssueDuFil | string | null;
}

export interface AntecedentDuFil {
  readonly user_id: number;
  readonly name: string;
  readonly conversation_id: number;
  readonly reported_at: string | null;
  /** L'issue de la dernière décision de l'autre fil ; `null` tant qu'il est à traiter. */
  readonly outcome: IssueDuFil | string | null;
}

export interface FilSignale {
  readonly conversation: {
    readonly id: number;
    readonly type: string | null;
    readonly participants_count: number;
    readonly agency: { readonly id: number; readonly name: string | null } | null;
    readonly property: { readonly id: number; readonly title: string | null; readonly reference: string | null } | null;
    readonly lease: { readonly id: number; readonly reference: string | null } | null;
  };
  readonly participants: readonly ParticipantDuFil[];
  readonly reports: readonly SignalementDuFil[];
  readonly reports_count: number;
  readonly oldest_at: string | null;
  readonly latest_at: string | null;
  readonly status: EtatDuFil;
  readonly handled: {
    readonly by: PersonneDuFil | null;
    readonly at: string | null;
    readonly outcome: IssueDuFil | string | null;
    readonly note: string | null;
  } | null;
  readonly prior: readonly AntecedentDuFil[];
}

export interface FilsSignalesResponse {
  readonly data: readonly FilSignale[];
  readonly meta: {
    readonly total: number;
    readonly current_page: number;
    readonly last_page: number;
    readonly per_page: number;
    /** Le nombre de FILS de chaque état, sans filtre. */
    readonly counts?: { readonly open: number; readonly handled: number };
  };
}

export const PAR_PAGE_DES_FILS = 25;

/** Les paramètres d'URL que pose la barre de filtres (« Réinitialiser » les reprend). */
export const PARAMETRES_DES_FILS = ['filter[status]', 'filter[reason]', 'filter[agency_id]'] as const;

export interface FiltresDesFils {
  readonly etat: EtatDuFil;
  readonly motif?: MotifDeSignalement;
  readonly agence?: number;
  readonly page: number;
}

const dans = <T extends string>(liste: readonly T[], valeur: string | null | undefined): T | undefined =>
  valeur !== null && valeur !== undefined && (liste as readonly string[]).includes(valeur) ? (valeur as T) : undefined;

/** Les filtres lus dans l'URL ; une valeur inconnue est ignorée (l'API la refuserait en 422). */
export function filtresDesFilsDepuisUrl(url: Pick<URLSearchParams, 'get'>): FiltresDesFils {
  const agence = Number.parseInt(url.get('filter[agency_id]') ?? '', 10);
  return {
    etat: dans(ETATS_DU_FIL, url.get('filter[status]')) ?? 'open',
    motif: dans(MOTIFS_DE_SIGNALEMENT, url.get('filter[reason]')),
    agence: Number.isFinite(agence) && agence > 0 ? agence : undefined,
    page: Math.max(1, Number.parseInt(url.get('page') ?? '1', 10) || 1),
  };
}

export function requeteDesFils(f: FiltresDesFils): URLSearchParams {
  const qs = new URLSearchParams();
  qs.set('filter[status]', f.etat);
  if (f.motif) qs.set('filter[reason]', f.motif);
  if (f.agence) qs.set('filter[agency_id]', String(f.agence));
  qs.set('sort', 'oldest');
  qs.set('page', String(f.page));
  qs.set('per_page', String(PAR_PAGE_DES_FILS));
  return qs;
}

/**
 * Sous `['super-admin', 'conversation-reports']`, que « Marquer traité » invalide : la liste ET la pastille de l'onglet
 * (`compte`, lu par `queueCountQueryOptions('conversation-reports-open')`).
 */
export const clesDesConversationsSignalees = {
  tout: ['super-admin', 'conversation-reports'] as const,
  compte: ['super-admin', 'conversation-reports', 'open-count'] as const,
  liste: (f: FiltresDesFils) => ['super-admin', 'conversation-reports', 'fils', f] as const,
};

export async function fetchFilsSignales(f: FiltresDesFils): Promise<FilsSignalesResponse> {
  return appelBff<FilsSignalesResponse>(cheminApi`/api/super-admin/conversation-reports?${requeteDesFils(f)}`);
}

/** Le compte de l'onglet : `meta.counts.open` (fils à traiter, sans filtre), une page d'un fil. */
export async function fetchCompteDesFilsATraiter(): Promise<number> {
  const reponse = await appelBff<FilsSignalesResponse>('/api/super-admin/conversation-reports?filter[status]=open&per_page=1');
  return reponse.meta?.counts?.open ?? reponse.meta?.total ?? 0;
}

export interface DecisionSurLeFil {
  readonly outcome: IssueDuFil;
  readonly note: string | null;
}

export async function marquerLeFilTraite(conversationId: number, decision: DecisionSurLeFil): Promise<{ data: FilSignale }> {
  return appelBff<{ data: FilSignale }>(cheminApi`/api/super-admin/conversation-reports/conversations/${conversationId}/handle`, {
    method: 'POST',
    body: decision.note === null ? { outcome: decision.outcome } : decision,
  });
}

/** Une précision est requise pour toute issue autre que « Sans suite » (règle de l'API). */
export const precisionRequise = (issue: IssueDuFil | null) => issue !== null && issue !== 'dismissed';

export const decisionComplete = (issue: IssueDuFil | null, precision: string) =>
  issue !== null && (!precisionRequise(issue) || precision.trim() !== '');
