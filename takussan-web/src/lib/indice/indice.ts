import type { Locale } from '@/i18n/config';
import { LANGUES_DES_GUIDES } from '@/lib/guides/langues';

/**
 * TCK-3032 (ADR-0141 § 3) — l'indice Takussan des prix DEMANDÉS, côté front : la forme des réponses de
 * `GET /api/public/market-index` (TCK-3031), les cases à afficher, leur ordre et leurs colonnes.
 *
 * Module PUR (ni React, ni `next/*`) : le proxy importe {@link estCheminDeLIndice}.
 *
 * ⚠ **Une case non publiée ne s'affiche JAMAIS** — ni son chiffre, ni sa taille d'échantillon, ni sa
 * citation. L'API ne les sert déjà pas (`MarketIndexSnapshot::scopeServie()`) ; {@link casesPubliees} le
 * redit ici, au SEUL point par lequel passent la page de l'indice, le bloc des pages de lieu et la phrase de
 * citation, avec le seuil que l'API publie (`meta.threshold`), jamais un nombre recopié. Une régression
 * côté API (une case sous le seuil servie) ne fait donc pas sortir de chiffre.
 */

export type MetriqueDeLIndice = 'monthly_rent' | 'price_per_sqm';
export type ContratDeLIndice = 'rent' | 'sale';
export type GroupeDeLIndice = 'apartment' | 'room' | 'house' | 'land' | 'commercial';

/** Le lieu d'une case, tel que l'API le rend. */
export type LieuDeLIndice = {
  readonly type: 'city' | 'neighborhood';
  readonly id: number;
  readonly name: string;
  readonly slug: string;
  readonly city: { readonly name: string; readonly slug: string } | null;
};

/** Une case de `GET /api/public/market-index` (`PublicMarketIndexController::formater()`). */
export type CaseDeLIndice = {
  readonly period: string;
  readonly method_version: number;
  readonly place: LieuDeLIndice;
  readonly contract: ContratDeLIndice;
  readonly type_group: GroupeDeLIndice;
  /** 1, 2, 3, 4 (= 4 et plus) ; `null` = toutes tailles. */
  readonly bedrooms: number | null;
  readonly metric: MetriqueDeLIndice;
  readonly currency: string;
  readonly median: number;
  readonly q1: number;
  readonly q3: number;
  readonly sample_size: number;
};

export type MetaDeLIndice = {
  readonly measure: string;
  readonly method_version: number;
  readonly threshold: number;
  readonly window_days: number;
  readonly license: { readonly name: string; readonly url: string; readonly attribution: string };
  /** `AAAA-MM` de la dernière période publiée ; `null` : rien n'est publié. */
  readonly period?: string | null;
  /** `AAAA-MM` de la première période servie (borne gauche de `temporalCoverage`) ; `null` : rien n'est publié. */
  readonly first_period?: string | null;
  /** `AAAA-MM` du dernier mois figé, même sans case servie : postérieur à `period`, il n'a rien publié (TCK-3224). */
  readonly latest_snapshot_period?: string | null;
};

export type ReponseDeLIndice = { readonly data: readonly CaseDeLIndice[]; readonly meta: MetaDeLIndice };

/** Les langues de l'indice — celles des pages éditoriales (ADR-0141 § 5) : `fr`, `en` ; `/wo/…` redirige. */
export const LANGUES_DE_L_INDICE: readonly Locale[] = LANGUES_DES_GUIDES;

export function estLangueDeLIndice(valeur: string): boolean {
  return (LANGUES_DE_L_INDICE as readonly string[]).includes(valeur);
}

export const CHEMIN_DE_L_INDICE = '/price-index';
export const CHEMIN_DE_LA_METHODE = '/price-index/method';

/** Le chemin du CSV, sur l'API publique (`urlApiPublique`). */
export const CHEMIN_API_DU_CSV = '/public/market-index.csv';

/** Un chemin SANS langue désigne-t-il l'indice ? Ancré sur une frontière de segment : jamais `/price-indexx`. */
export function estCheminDeLIndice(chemin: string): boolean {
  return /^\/price-index(?:\/|$)/.test(chemin);
}

/**
 * LE filtre de publication du front : une case n'est rendue que si sa taille d'échantillon atteint le seuil
 * que l'API publie. Un seuil absent ou invalide ne laisse rien passer.
 */
export function casesPubliees(reponse: ReponseDeLIndice | null): readonly CaseDeLIndice[] {
  if (!reponse) return [];
  const seuil = reponse.meta?.threshold;
  if (typeof seuil !== 'number' || !Number.isFinite(seuil) || seuil < 1) return [];
  return reponse.data.filter((c) => Number.isFinite(c.sample_size) && c.sample_size >= seuil && Number.isFinite(c.median));
}

const ORDRE_DES_GROUPES: readonly GroupeDeLIndice[] = ['apartment', 'room', 'house', 'land', 'commercial'];

/** La clé d'une colonne : type regroupé × chambres (`apartment:2`, `house:-`). */
export function cleDeColonne(c: Pick<CaseDeLIndice, 'type_group' | 'bedrooms'>): string {
  return `${c.type_group}:${c.bedrooms ?? '-'}`;
}

export type ColonneDeLIndice = { readonly cle: string; readonly type: GroupeDeLIndice; readonly chambres: number | null };

/** Les colonnes d'un contrat, DÉRIVÉES des cases publiées (jamais une liste fixe) : groupe, puis toutes tailles, puis 1 → 4. */
export function colonnesDe(cases: readonly CaseDeLIndice[]): readonly ColonneDeLIndice[] {
  const vues = new Map<string, ColonneDeLIndice>();
  for (const c of cases) vues.set(cleDeColonne(c), { cle: cleDeColonne(c), type: c.type_group, chambres: c.bedrooms });
  return [...vues.values()].sort(
    (a, b) =>
      ORDRE_DES_GROUPES.indexOf(a.type) - ORDRE_DES_GROUPES.indexOf(b.type) || (a.chambres ?? 0) - (b.chambres ?? 0),
  );
}

/** Une ville et ses quartiers, avec leurs cases, pour un contrat. */
export type VilleDeLIndice = {
  readonly nom: string;
  readonly slug: string;
  readonly ville: ReadonlyMap<string, CaseDeLIndice>;
  readonly quartiers: readonly { readonly nom: string; readonly slug: string; readonly cases: ReadonlyMap<string, CaseDeLIndice> }[];
};

/** Regroupe les cases d'un contrat par ville, puis par quartier (ordre alphabétique de la locale). */
export function parVille(cases: readonly CaseDeLIndice[], locale: string): readonly VilleDeLIndice[] {
  type Brouillon = { nom: string; slug: string; ville: Map<string, CaseDeLIndice>; quartiers: Map<string, { nom: string; slug: string; cases: Map<string, CaseDeLIndice> }> };
  const villes = new Map<string, Brouillon>();
  const villeDe = (nom: string, slug: string) => {
    let v = villes.get(slug);
    if (!v) {
      v = { nom, slug, ville: new Map(), quartiers: new Map() };
      villes.set(slug, v);
    }
    return v;
  };
  for (const c of cases) {
    if (c.place.type === 'city') {
      villeDe(c.place.name, c.place.slug).ville.set(cleDeColonne(c), c);
    } else if (c.place.city) {
      const v = villeDe(c.place.city.name, c.place.city.slug);
      let q = v.quartiers.get(c.place.slug);
      if (!q) {
        q = { nom: c.place.name, slug: c.place.slug, cases: new Map() };
        v.quartiers.set(c.place.slug, q);
      }
      q.cases.set(cleDeColonne(c), c);
    }
  }
  const tri = (a: { nom: string }, b: { nom: string }) => a.nom.localeCompare(b.nom, locale);
  return [...villes.values()].sort(tri).map((v) => ({ ...v, quartiers: [...v.quartiers.values()].sort(tri) }));
}

/** La période `AAAA-MM` → une date au milieu du mois (aucun fuseau ne la fait changer de mois). */
export function dateDeLaPeriode(periode: string): Date | null {
  const m = /^(\d{4})-(\d{2})$/.exec(periode);
  if (!m) return null;
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, 15, 12));
}

/** Le chemin de la page de lieu d'une case. */
export function cheminDuLieuDeLaCase(lieu: LieuDeLIndice): string {
  const segments = lieu.type === 'city' ? ['places', lieu.slug] : ['places', lieu.city?.slug ?? '', lieu.slug];
  return `/${segments.map(encodeURIComponent).join('/')}`;
}

/** La case mise en avant pour la citation : le plus grand échantillon, puis l'ordre des colonnes. */
export function caseEnAvant(cases: readonly CaseDeLIndice[]): CaseDeLIndice | null {
  let meilleure: CaseDeLIndice | null = null;
  for (const c of cases) if (!meilleure || c.sample_size > meilleure.sample_size) meilleure = c;
  return meilleure;
}

/** L'identifiant stable d'une case dans une page (lieu, contrat, colonne). */
export function idDeCase(c: CaseDeLIndice): string {
  return `${c.place.type}-${c.place.id}-${c.contract}-${cleDeColonne(c)}-${c.metric}`;
}
