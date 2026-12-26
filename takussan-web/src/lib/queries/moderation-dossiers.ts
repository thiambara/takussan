import { appelBff } from '@/lib/bff';
import { cheminApi } from '@/lib/chemin-api';
import type { ModerationReasonCode } from '@/lib/moderation-reasons';
import type { ModerationDecision, ModerationDecisionPayload, ModerationSourceType } from '@/types/super-admin';

/**
 * TCK-3052 — **la file de modération en dossiers** (`GET /api/admin/moderation/dossiers`, TCK-3050) : un dossier par
 * objet jugé (un bien, un avis), ses sources ouvertes et ce qu'il faut VOIR pour trancher. La forme est celle de
 * `App\Services\Admin\ModerationDossierPresenter`, recopiée ici telle quelle.
 *
 * `fields[]` est inerte sur cette route (le présentateur assemble la forme à la main, comme `index`) : la requête ne
 * porte que les filtres, le tri et la page.
 *
 * Toute personne y est `{ id, name }` (`nameWithoutContact`) : jamais un e-mail ni un téléphone — le `support` lit
 * aussi cette file.
 */

export type OngletDeModeration = 'property' | 'review';

export interface PersonneDeModeration {
  readonly id: number;
  readonly name: string;
}

export interface SourceDuDossier {
  /** L'identifiant de la source dans la file (`property_report:12`), celui que `decide` attend. */
  readonly queue_id: string;
  readonly source_type: ModerationSourceType;
  readonly decisions: readonly ModerationDecision[];
  readonly reason_code: string | null;
  /** L'entrée dans la file (`submitted_at` pour un bien à valider). */
  readonly created_at: string | null;
  /** Le signalant d'une annonce ; `null` pour un soupçon (détection automatique), un avis, un anonyme. */
  readonly reporter: PersonneDeModeration | null;
  readonly details: string | null;
}

export interface PhotoDuBien {
  readonly url: string | null;
  readonly thumb_url: string | null;
}

export interface BienDuDossier {
  readonly id: number;
  readonly title: string | null;
  readonly reference: string | null;
  readonly type: string | null;
  readonly transaction: string | null;
  readonly price: number | null;
  /** P328.07 — la devise de `price`. */
  readonly currency: string | null;
  readonly rent_period: string | null;
  readonly surface: number | null;
  readonly address_line: string | null;
  readonly city: string | null;
  readonly neighborhood: string | null;
  readonly description_excerpt: string | null;
  readonly photos: readonly PhotoDuBien[];
  readonly is_public: boolean;
  /** « Voir sur le site ↗ » : seulement pour un bien en ligne. */
  readonly public_slug: string | null;
  readonly platform_hold_at: string | null;
}

export interface DoublonDuDossier {
  readonly queue_id: string;
  /** La valeur stockée du signal (`photo`, `address`). */
  readonly signal: string;
  readonly distance: number | null;
  /** L'annonce d'origine (l'autre de la paire). */
  readonly matched: BienDuDossier | null;
  readonly matched_agency: { readonly id: number; readonly name: string } | null;
}

export interface SignalementDAvis {
  readonly by: PersonneDeModeration | null;
  readonly by_kind: 'agency' | 'user';
  readonly reason_code: string;
  readonly details: string | null;
  readonly at: string | null;
}

export interface AvisDuDossier {
  readonly id: number;
  readonly rating: number | null;
  readonly title: string | null;
  readonly content: string | null;
  readonly created_at: string | null;
  readonly target: { readonly type: 'property' | 'agency' | 'agent' | 'service_provider' | null; readonly id: number; readonly label: string | null };
  readonly author: PersonneDeModeration | null;
  readonly eligibility: { readonly context_type: string; readonly context_label: string | null } | null;
  readonly reports: readonly SignalementDAvis[];
}

export interface PriseDuDossier {
  readonly by: PersonneDeModeration | null;
  readonly claimed_at: string | null;
  readonly expires_at: string | null;
}

export interface DossierDeModeration {
  /** La clé du dossier (`subject:property:12`) : celle de la prise en charge. */
  readonly key: string;
  readonly type: OngletDeModeration;
  readonly oldest_at: string | null;
  /** L'âge du dossier (sa plus vieille source), calculé par le serveur. */
  readonly age_minutes: number | null;
  readonly agency: { readonly id: number; readonly name: string } | null;
  readonly claim: PriseDuDossier | null;
  readonly sources: readonly SourceDuDossier[];
  readonly counts: { readonly pending_review: number; readonly reports: number; readonly duplicates: number };
  readonly suspicious: { readonly flag: boolean; readonly signals: readonly string[] };
  readonly property: BienDuDossier | null;
  readonly duplicates: readonly DoublonDuDossier[];
  readonly review: AvisDuDossier | null;
}

export interface FileDeModerationResponse {
  readonly data: readonly DossierDeModeration[];
  readonly meta: {
    readonly total: number;
    readonly current_page: number;
    readonly last_page: number;
    readonly per_page: number;
    /** Les dossiers par onglet, sous les mêmes filtres (l'onglet mis à part). */
    readonly counts: { readonly property: number; readonly review: number };
    /** Les dossiers de l'onglet qui attendent depuis plus de `OVERDUE_DAYS` (7) jours : toute la file, pas la page. */
    readonly overdue: number;
    readonly last_decision: { readonly by: PersonneDeModeration | null; readonly at: string | null } | null;
  };
}

/** Le résultat d'une décision : ce qu'elle a fermé (la source décidée et ses sœurs). */
export interface ResultatDeDecision {
  readonly id: string;
  readonly decision: ModerationDecision;
  readonly dossier?: string;
  readonly closed?: readonly string[];
}

/** Un élément d'un lot : `ok`, ce qu'il a fermé (ou l'élément qui l'a fermé avant lui), ou son refus. */
export interface ResultatDeLot {
  readonly id: string;
  readonly ok: boolean;
  readonly decision?: ModerationDecision;
  readonly closed?: readonly string[];
  readonly closed_by?: string;
  readonly status?: number;
  readonly code?: string;
}

/* ─────────────────────────────────────────── L'URL ─────────────────────────────────────────── */

export const TRIS_DE_MODERATION = ['oldest', '-oldest', 'flagged', 'suspicious'] as const;
export type TriDeModeration = (typeof TRIS_DE_MODERATION)[number];

export const SOURCES_DE_BIEN = ['pending_review', 'report', 'duplicate'] as const;
export type SourceDeBien = (typeof SOURCES_DE_BIEN)[number];

/** `hidden` (TCK-3674) : les avis masqués, que la file ne montre que sous ce filtre. */
export const ETATS_D_AVIS = ['pending', 'flagged', 'hidden'] as const;
export type EtatDAvis = (typeof ETATS_D_AVIS)[number];

export const PAR_PAGE_DE_MODERATION = 20;

/** Les paramètres d'URL que la barre de filtres pose (et que « Réinitialiser » reprend). */
export const PARAMETRES_DE_FILTRE = ['filter[source]', 'filter[status]', 'filter[agency_id]', 'sort'] as const;

export interface FiltresDeModeration {
  readonly onglet: OngletDeModeration;
  readonly source?: SourceDeBien;
  readonly etat?: EtatDAvis;
  readonly agence?: number;
  readonly tri: TriDeModeration;
  readonly page: number;
}

const dans = <T extends string>(liste: readonly T[], valeur: string | null | undefined): T | undefined =>
  valeur !== null && valeur !== undefined && (liste as readonly string[]).includes(valeur) ? (valeur as T) : undefined;

/** Les filtres d'un onglet, lus dans l'URL. Une valeur inconnue est ignorée (l'API la refuserait en 422). */
export function filtresDepuisUrl(onglet: OngletDeModeration, url: Pick<URLSearchParams, 'get'>): FiltresDeModeration {
  const agence = Number.parseInt(url.get('filter[agency_id]') ?? '', 10);
  return {
    onglet,
    source: onglet === 'property' ? dans(SOURCES_DE_BIEN, url.get('filter[source]')) : undefined,
    etat: onglet === 'review' ? dans(ETATS_D_AVIS, url.get('filter[status]')) : undefined,
    agence: Number.isFinite(agence) && agence > 0 ? agence : undefined,
    tri: dans(TRIS_DE_MODERATION, url.get('sort')) ?? 'oldest',
    page: Math.max(1, Number.parseInt(url.get('page') ?? '1', 10) || 1),
  };
}

/** La requête envoyée : l'onglet, le tri et la page toujours explicites. */
export function requeteDeLaFile(f: FiltresDeModeration): URLSearchParams {
  const qs = new URLSearchParams();
  qs.set('filter[type]', f.onglet);
  if (f.source) qs.set('filter[source]', f.source);
  if (f.etat) qs.set('filter[status]', f.etat);
  if (f.agence) qs.set('filter[agency_id]', String(f.agence));
  qs.set('sort', f.tri);
  qs.set('page', String(f.page));
  qs.set('per_page', String(PAR_PAGE_DE_MODERATION));
  return qs;
}

/** Sous `['super-admin', 'moderation']`, que chaque décision invalide (le compteur de la colonne compris). */
export const cleDeLaFile = (f: FiltresDeModeration) => ['super-admin', 'moderation', 'dossiers', f] as const;

export async function fetchFileDeModeration(f: FiltresDeModeration): Promise<FileDeModerationResponse> {
  return appelBff<FileDeModerationResponse>(cheminApi`/api/super-admin/moderation/dossiers?${requeteDeLaFile(f).toString()}`);
}

export async function deciderUneSource(queueId: string, payload: ModerationDecisionPayload): Promise<{ data: ResultatDeDecision }> {
  return appelBff<{ data: ResultatDeDecision }>(cheminApi`/api/super-admin/moderation/${queueId}/decide`, { method: 'POST', body: payload });
}

export async function deciderEnLot(ids: readonly string[], payload: ModerationDecisionPayload): Promise<{ data: ResultatDeLot[] }> {
  return appelBff<{ data: ResultatDeLot[] }>('/api/super-admin/moderation/decide-batch', { method: 'POST', body: { ids, ...payload } });
}

/** La prise en charge se fait par la clé du DOSSIER (`subject:property:12`) : elle protège toutes ses sources. */
export async function prendreLeDossier(cle: string): Promise<unknown> {
  return appelBff(cheminApi`/api/super-admin/moderation/${cle}/claim`, { method: 'POST' });
}

export async function rendreLeDossier(cle: string): Promise<void> {
  await appelBff<null>(cheminApi`/api/super-admin/moderation/${cle}/claim`, { method: 'DELETE' });
}

/**
 * AC6 — `/super-admin/moderation?filter[type]=review` (l'accueil, le sujet d'un avis) mène à l'onglet Avis, les
 * autres paramètres gardés ; `null` quand il n'y a rien à rediriger.
 */
export function redirectionVersLesAvis(params: Readonly<Record<string, string | string[] | undefined>>): string | null {
  if (params['filter[type]'] !== 'review') return null;
  const qs = new URLSearchParams();
  for (const [cle, valeur] of Object.entries(params)) {
    if (cle === 'filter[type]' || valeur === undefined) continue;
    for (const v of Array.isArray(valeur) ? valeur : [valeur]) qs.append(cle, v);
  }
  const requete = qs.toString();
  return `/super-admin/moderation/avis${requete ? `?${requete}` : ''}`;
}

/* ─────────────────────────────────────────── Le dossier ─────────────────────────────────────────── */

/** Ce que la liste dit d'un dossier, par ordre de gravité : un doublon, un signalement, un bien à valider ; un avis. */
export type NatureDuDossier = 'duplicate' | 'report' | 'pending_review' | 'review_suspicious' | 'review_flagged' | 'review_pending' | 'review_hidden';

export function natureDuDossier(d: DossierDeModeration): NatureDuDossier {
  if (d.type === 'review') {
    // Masqué l'emporte sur suspect ou signalé : l'avis est tranché, il ne lui reste que d'être republié.
    if (d.sources.some((s) => s.reason_code === 'hidden')) return 'review_hidden';
    if (d.suspicious.flag) return 'review_suspicious';
    return d.counts.reports > 0 ? 'review_flagged' : 'review_pending';
  }
  if (d.counts.duplicates > 0) return 'duplicate';
  if (d.counts.reports > 0) return 'report';
  return 'pending_review';
}

const SOURCE_DE_LA_NATURE: Record<NatureDuDossier, ModerationSourceType> = {
  duplicate: 'suspected_duplicate',
  report: 'property_report',
  pending_review: 'property',
  review_suspicious: 'review',
  review_flagged: 'review',
  review_pending: 'review',
  review_hidden: 'review',
};

/**
 * La source qui porte les décisions du dossier : celle de sa nature (un dossier « doublon » se tranche comme un
 * doublon, même s'il porte aussi un signalement — masquer ferme TOUTES ses sources, TCK-3050).
 */
export function sourcePrincipale(d: DossierDeModeration): SourceDuDossier | null {
  const type = SOURCE_DE_LA_NATURE[natureDuDossier(d)];
  return d.sources.find((s) => s.source_type === type) ?? d.sources[0] ?? null;
}

export function decisionsDuDossier(d: DossierDeModeration): readonly ModerationDecision[] {
  return sourcePrincipale(d)?.decisions ?? [];
}

/**
 * Les `queue_id` à envoyer pour décider l'OBJET. L'API décide une source ; l'écran décide un dossier :
 *
 *  · `hide` / `remove` : une seule source suffit — l'API ferme toutes les sources ouvertes du bien (signalements et
 *    soupçons), et dit lesquelles dans `closed` ;
 *  · `reject` d'un doublon (« Classer : pas un doublon ») : la seule paire affichée — un autre original peut être un
 *    vrai doublon (TCK-3050) ;
 *  · `reject` d'un signalement (« Classer le signalement ») : TOUS les signalements ouverts du bien, que l'API ne
 *    ferme qu'un à un ;
 *  · `approve` / `reject` d'un bien à valider, toute décision d'un avis : la source elle-même.
 */
export function idsADecider(d: DossierDeModeration, decision: ModerationDecision, paire = 0): readonly string[] {
  const principale = sourcePrincipale(d);
  if (principale === null) return [];
  if (principale.source_type === 'suspected_duplicate') {
    if (decision === 'reject') {
      const doublon = d.duplicates[paire] ?? d.duplicates[0];
      return [doublon?.queue_id ?? principale.queue_id];
    }
    return [principale.queue_id];
  }
  if (principale.source_type === 'property_report' && decision === 'reject') {
    return d.sources.filter((s) => s.source_type === 'property_report').map((s) => s.queue_id);
  }
  return [principale.queue_id];
}

/** Le motif est complet : approuver n'en demande pas ; « Autre motif » demande la précision ; republier, quelques mots. */
export function motifComplet(decision: ModerationDecision, code: ModerationReasonCode | '', precision: string): boolean {
  if (decision === 'approve') return true;
  if (decision === 'republish') return precision.trim().length > 0;
  if (code === '') return false;
  return code !== 'other' || precision.trim().length > 0;
}

export function charge(decision: ModerationDecision, code: ModerationReasonCode | '', precision: string): ModerationDecisionPayload {
  return decision === 'approve' || decision === 'republish'
    ? { decision, reason: precision.trim() || undefined }
    : { decision, reason_code: code || undefined, reason: precision.trim() || undefined };
}

/** Une prise expirée ne tient plus personne : l'API la laisse reprendre. */
export function priseActive(prise: PriseDuDossier | null, maintenant = Date.now()): prise is PriseDuDossier {
  return prise !== null && (prise.expires_at === null || new Date(prise.expires_at).getTime() > maintenant);
}

/**
 * Les raccourcis du clavier (super-admin seul) : `A` approuver, `M` masquer, `C` classer. « Classer » n'est
 * `reject` que pour un signalement ou un doublon — le refus d'un bien à valider n'a pas de touche ; supprimer non plus.
 */
export function decisionDeLaTouche(touche: string, source: ModerationSourceType | undefined): ModerationDecision | null {
  const t = touche.toLowerCase();
  if (t === 'a') return 'approve';
  if (t === 'm') return 'hide';
  if (t === 'c' && (source === 'property_report' || source === 'suspected_duplicate')) return 'reject';
  return null;
}

/** Les soupçons de doublon qu'une décision a fermés (`closed` de l'API). */
export const soupconsFermes = (fermes: readonly string[] | undefined): number =>
  (fermes ?? []).filter((id) => id.startsWith('suspected_duplicate:')).length;

export const signalementsFermes = (fermes: readonly string[] | undefined): number =>
  (fermes ?? []).filter((id) => id.startsWith('property_report:')).length;
