import { appelBff } from '@/lib/bff';
import { cheminApi } from '@/lib/chemin-api';
import type { ModerationReasonCode } from '@/lib/moderation-reasons';

/**
 * TCK-3053 (audit 11 § 2, chantier B) — le catalogue des biens de la console, lu par l'espace de la console
 * (`/api/admin/properties`, `super_admin` seul) par le relais `/api/super-admin-properties`. Il lisait `/api/properties`,
 * la route de l'agence : un `viewer` y recevait 200 et `total = 0`, et la page concluait « Aucun bien à afficher ».
 */

/** Les colonnes de la table, et rien d'autre (`fields[properties]`) ; la confiance, la ville et l'agence sont toujours rendues. */
export const CATALOGUE_FIELDS = [
  'id',
  // La clé étrangère de `include=agency` : sans elle, l'agence revient nulle (cf. `ADMIN_PROPERTY_FIELDS`).
  'agency_id',
  'reference_number',
  'title',
  'type',
  'contract_type',
  'rent_period',
  'status',
  'price',
  'currency',
  'published_at',
  'updated_at',
] as const;

export const PAR_PAGE_DU_CATALOGUE = 20;

export const FILTRES_DE_CONFIANCE = ['hold', 'reported', 'duplicate', 'pending_review'] as const;
export type FiltreDeConfiance = (typeof FILTRES_DE_CONFIANCE)[number];

export const TRIS_DU_CATALOGUE = ['-updated_at', 'updated_at', '-price', 'price', '-published_at', 'published_at'] as const;
export type TriDuCatalogue = (typeof TRIS_DU_CATALOGUE)[number];

/** La confiance d'un bien : le verrou de la plateforme, les signalements et soupçons ouverts, l'attente de validation. */
export interface ConfianceDuBien {
  readonly platform_hold_at: string | null;
  readonly open_reports: number;
  readonly open_duplicates: number;
  readonly pending_review: boolean;
}

export interface BienDuCatalogue {
  readonly id: number;
  readonly reference_number: string;
  readonly title: string;
  readonly type: string | null;
  readonly contract_type: string | null;
  readonly rent_period: 'daily' | 'weekly' | 'monthly' | 'yearly' | null;
  readonly status: string | null;
  readonly price: number;
  readonly currency: string | null;
  readonly published_at: string | null;
  readonly updated_at: string | null;
  readonly location: { readonly city: string | null };
  readonly agency: { readonly id: number; readonly name: string } | null;
  readonly trust: ConfianceDuBien;
  /** TCK-3053 — la vignette de la carte du téléphone (`include=mainPhoto`, conversion `thumbnail`) ; `null` sans photo. */
  readonly main_photo_url?: string | null;
}

export interface CatalogueDesBiens {
  readonly data: BienDuCatalogue[];
  readonly meta: { readonly total: number; readonly current_page: number; readonly last_page: number; readonly per_page: number };
}

export interface PersonneNommee {
  readonly id: number;
  readonly name: string;
}

export type EvenementDuBien =
  | 'created'
  | 'published'
  | 'unpublished'
  | 'archived'
  | 'hidden'
  | 'removed'
  | 'approved'
  | 'rejected'
  | 'report_received'
  | 'report_dismissed'
  | 'duplicate_dismissed';

export interface LigneDHistorique {
  readonly event: EvenementDuBien;
  readonly at: string;
  readonly causer: PersonneNommee | null;
  readonly reason_code?: string | null;
}

export interface FicheDuBien {
  readonly id: number;
  readonly reference_number: string;
  readonly title: string;
  readonly type: string | null;
  readonly contract_type: string | null;
  readonly rent_period: BienDuCatalogue['rent_period'];
  readonly status: string | null;
  readonly visibility: string | null;
  readonly price: number;
  readonly currency: string | null;
  readonly published_at: string | null;
  readonly updated_at: string | null;
  readonly location: { readonly city: string | null; readonly neighborhood: string | null };
  readonly agency: PersonneNommee | null;
  readonly photos: readonly string[];
  readonly trust: ConfianceDuBien;
  readonly hold: { readonly at: string | null; readonly by: PersonneNommee | null; readonly reason_code: string | null; readonly reason: string | null } | null;
  readonly history: readonly LigneDHistorique[];
  readonly moderation_key: string | null;
  readonly public_slug: string | null;
}

/** Les filtres de la page, tels que l'URL les porte. */
export interface FiltresDuCatalogue {
  readonly recherche?: string;
  readonly agence?: number;
  readonly statut?: string;
  readonly type?: string;
  readonly visibilite?: string;
  /** P167.07 (TCK-2087) — « publiés » au sens du catalogue : `filter[public]=1`, posé par la tuile « Biens publiés ». */
  readonly publics?: boolean;
  readonly confiance?: FiltreDeConfiance;
  readonly tri: TriDuCatalogue;
  readonly page: number;
}

/** Les paramètres d'URL qui portent un FILTRE (« Effacer les filtres » les retire) — `page` et `sort` n'en sont pas. */
export const PARAMS_DE_FILTRE_DU_CATALOGUE = [
  'filter[search]',
  'filter[agency_id]',
  'filter[status]',
  'filter[type]',
  'filter[visibility]',
  'filter[public]',
  'filter[trust]',
] as const;

function dans<T extends string>(valeurs: readonly T[], valeur: string | null): T | undefined {
  return valeur !== null && (valeurs as readonly string[]).includes(valeur) ? (valeur as T) : undefined;
}

export function filtresDuCatalogueDepuisUrl(url: Pick<URLSearchParams, 'get'>): FiltresDuCatalogue {
  const agence = Number.parseInt(url.get('filter[agency_id]') ?? '', 10);
  return {
    recherche: url.get('filter[search]') || undefined,
    agence: Number.isFinite(agence) && agence > 0 ? agence : undefined,
    statut: url.get('filter[status]') || undefined,
    type: url.get('filter[type]') || undefined,
    visibilite: url.get('filter[visibility]') || undefined,
    publics: url.get('filter[public]') === '1' ? true : undefined,
    confiance: dans(FILTRES_DE_CONFIANCE, url.get('filter[trust]')),
    tri: dans(TRIS_DU_CATALOGUE, url.get('sort')) ?? '-updated_at',
    page: Math.max(1, Number.parseInt(url.get('page') ?? '1', 10) || 1),
  };
}

export function requeteDuCatalogue(f: FiltresDuCatalogue): URLSearchParams {
  const qs = new URLSearchParams();
  qs.set('fields[properties]', CATALOGUE_FIELDS.join(','));
  qs.set('include', 'address,agency,mainPhoto');
  if (f.recherche) qs.set('filter[search]', f.recherche);
  if (f.agence) qs.set('filter[agency_id]', String(f.agence));
  if (f.statut) qs.set('filter[status]', f.statut);
  if (f.type) qs.set('filter[type]', f.type);
  if (f.visibilite) qs.set('filter[visibility]', f.visibilite);
  if (f.publics) qs.set('filter[public]', '1');
  if (f.confiance) qs.set('filter[trust]', f.confiance);
  qs.set('sort', f.tri);
  qs.set('page', String(f.page));
  qs.set('per_page', String(PAR_PAGE_DU_CATALOGUE));
  return qs;
}

/** Sous `['super-admin', 'properties']`, que le retrait et l'archivage invalident. */
export const CLE_DU_CATALOGUE = ['super-admin', 'properties'] as const;
/** Toutes les pages lues du catalogue, sans les fiches. */
export const LISTES_DU_CATALOGUE = [...CLE_DU_CATALOGUE, 'liste'] as const;
export const cleDuCatalogue = (f: FiltresDuCatalogue) => [...LISTES_DU_CATALOGUE, f] as const;
export const cleDeLaFiche = (id: number) => [...CLE_DU_CATALOGUE, 'fiche', id] as const;

export async function fetchCatalogueDesBiens(f: FiltresDuCatalogue): Promise<CatalogueDesBiens> {
  return appelBff<CatalogueDesBiens>(cheminApi`/api/super-admin-properties?${requeteDuCatalogue(f).toString()}`);
}

export async function fetchFicheDuBien(id: number): Promise<{ data: FicheDuBien }> {
  return appelBff<{ data: FicheDuBien }>(cheminApi`/api/super-admin-properties/${id}`);
}

export interface RetraitDuSite {
  readonly decision: 'hide' | 'remove';
  readonly reason_code: ModerationReasonCode;
  readonly reason?: string;
}

export async function retirerDuSite(id: number, retrait: RetraitDuSite): Promise<unknown> {
  return appelBff<unknown>(cheminApi`/api/super-admin-properties/${id}/withdraw`, { method: 'POST', body: retrait });
}

export interface ResultatDArchivage {
  readonly id: number;
  readonly ok: boolean;
  readonly code: string | null;
}

export async function archiverDesBiens(ids: readonly number[], reason: string): Promise<{ data: ResultatDArchivage[] }> {
  return appelBff<{ data: ResultatDArchivage[] }>('/api/super-admin-properties/bulk-archive', { method: 'POST', body: { ids, reason } });
}
