import { appelBff } from '@/lib/bff';
import { cheminApi, requete } from '@/lib/chemin-api';
import type { MetaDePage } from '@/lib/queries/super-admin-propositions';

/**
 * TCK-3057 (ADR-0142 § 4, audit 11 §§ 3-5) — les lectures des Référentiels de la console, sur le contrat de TCK-3056 :
 *
 *  · la file UNIQUE des propositions (`GET admin/referentials/proposals`) : équipements et quartiers en attente, dans
 *    l'ordre de l'API (la plus ancienne d'abord), `meta.counts` indépendant du filtre ; ou les REFUSÉES (TCK-3676) ;
 *  · les quartiers APPROUVÉS avec l'état de leur photo et de leurs textes (`GET admin/geo/neighborhoods`, `meta.summary`) ;
 *  · la fiche d'un quartier (`GET admin/geo/neighborhoods/{id}`).
 *
 * Tout passe par le relais same-origin `app/api/super-admin/[...path]` (→ `/api/admin/…`). ⚠ Ni `fields[]` ni
 * `include=` : ces contrôleurs rendent une forme FIXE. Les décisions restent sur leurs routes
 * (`agirSurProposition`, `super-admin-propositions.ts`) ; la liste des équipements est lue côté serveur
 * (`fetchConsoleTagsAction`, au jeton de l'opérateur).
 */

/* ───────────────────────────────────────── Clés ───────────────────────────────────────── */

/** Fabrique des clés : tout sous `['super-admin', 'referentials']`, qu'une décision invalide d'un coup. */
export const referentielsKeys = {
  all: ['super-admin', 'referentials'] as const,
  propositions: (genre: GenreDeLaFile, page: number, refusees = false) => [...referentielsKeys.all, 'proposals', genre, page, refusees] as const,
  quartiers: (f: FiltresDesQuartiers) => [...referentielsKeys.all, 'neighborhoods', f.villeId, f.recherche, f.texte, f.page] as const,
  fiche: (id: number) => [...referentielsKeys.all, 'neighborhood', id] as const,
};

/* ─────────────────────────────────────── Propositions ─────────────────────────────────────── */

export type GenreDeProposition = 'amenity' | 'neighborhood';
export type GenreDeLaFile = GenreDeProposition | 'all';

export interface SourceDeProposition {
  readonly property_id: number;
  readonly title: string | null;
  readonly reference: string | null;
  readonly agency: { readonly id: number; readonly name: string } | null;
}

export interface PropositionDeLaFile {
  readonly kind: GenreDeProposition;
  readonly id: number;
  readonly name: string;
  readonly city: { readonly id: number; readonly name: string } | null;
  readonly proposed_by: { readonly id: number; readonly name: string } | null;
  readonly proposed_at: string | null;
  readonly properties_count: number;
  readonly similar: readonly { readonly id: number; readonly name: string }[];
  readonly sources: readonly SourceDeProposition[];
  readonly location: { readonly lat: number; readonly lng: number } | null;
}

export interface ComptesDesPropositions {
  readonly amenity: number;
  readonly neighborhood: number;
  readonly total: number;
}

export interface FileDesPropositions {
  readonly data: PropositionDeLaFile[];
  readonly meta: MetaDePage & { readonly counts: ComptesDesPropositions };
}

export async function lireLaFile(genre: GenreDeLaFile, page: number, refusees = false): Promise<FileDesPropositions> {
  const qs = new URLSearchParams();
  if (refusees) qs.set('filter[status]', 'rejected');
  if (genre !== 'all') qs.set('filter[kind]', genre);
  qs.set('page', String(page));
  qs.set('per_page', '20');
  return appelBff<FileDesPropositions>(cheminApi`/api/super-admin/referentials/proposals${requete(qs)}`);
}

/** La clé de ligne : un équipement et un quartier peuvent porter le même `id`. */
export function cleDeProposition(p: Pick<PropositionDeLaFile, 'kind' | 'id'>): string {
  return `${p.kind}-${p.id}`;
}

/** Le lien de l'annonce source : le catalogue de la console filtré sur sa référence (TCK-3053). */
export function lienDeLaSource(source: SourceDeProposition): string | null {
  const ref = source.reference?.trim() ?? '';
  if (ref === '') return null;
  return `/super-admin/properties?${new URLSearchParams({ 'filter[search]': ref }).toString()}`;
}

/* ───────────────────────────────────────── Quartiers ───────────────────────────────────────── */

export type EtatDePhoto = 'none' | 'uploaded' | 'commons';
export type EtatDeTexte = 'none' | 'draft' | 'published';
export type LangueDEtat = 'fr' | 'en';

export interface QuartierDuReferentiel {
  readonly id: number;
  readonly name: string;
  readonly city: { readonly id: number; readonly name: string };
  readonly addresses_count: number;
  readonly photo: EtatDePhoto;
  readonly text: Readonly<Record<LangueDEtat, EtatDeTexte>>;
  readonly cover: { readonly url: string; readonly source: string } | null;
}

export interface ResumeDesQuartiers {
  readonly neighborhoods: number;
  readonly without_text: number;
  readonly without_photo: number;
}

export interface PageDesQuartiers {
  readonly data: QuartierDuReferentiel[];
  readonly meta: MetaDePage & { readonly summary?: ResumeDesQuartiers };
}

export interface FiltresDesQuartiers {
  readonly villeId: number | null;
  readonly recherche: string;
  /** `none` : les seuls quartiers sans texte français (`filter[text]=none`, la définition du résumé). */
  readonly texte: 'all' | 'none';
  readonly page: number;
}

/** Les quartiers APPROUVÉS, les plus fournis en adresses d'abord (ce sont ceux de l'accueil). */
export async function listerLesQuartiers(f: FiltresDesQuartiers): Promise<PageDesQuartiers> {
  const qs = new URLSearchParams();
  qs.set('filter[status]', 'approved');
  if (f.villeId !== null) qs.set('filter[geo_city_id]', String(f.villeId));
  const recherche = f.recherche.trim();
  if (recherche !== '') qs.set('filter[search]', recherche);
  if (f.texte === 'none') qs.set('filter[text]', 'none');
  qs.set('sort', '-addresses_count');
  qs.set('page', String(f.page));
  qs.set('per_page', '25');
  return appelBff<PageDesQuartiers>(cheminApi`/api/super-admin/geo/neighborhoods${requete(qs)}`);
}

export interface FicheDeQuartier {
  readonly id: number;
  readonly name: string;
  readonly city: { readonly id: number; readonly name: string };
  readonly properties_count: number;
  readonly photo: { readonly state: EtatDePhoto; readonly url: string | null; readonly added_at: string | null };
  readonly text: Readonly<Record<LangueDEtat, EtatDeTexte>>;
  readonly latest_properties: readonly {
    readonly id: number;
    readonly title: string | null;
    readonly reference: string | null;
    readonly agency: { readonly id: number; readonly name: string } | null;
    readonly created_at: string | null;
  }[];
  readonly public_path: string;
}

export async function lireLaFiche(id: number): Promise<FicheDeQuartier> {
  return (await appelBff<{ data: FicheDeQuartier }>(cheminApi`/api/super-admin/geo/neighborhoods/${id}`)).data;
}
