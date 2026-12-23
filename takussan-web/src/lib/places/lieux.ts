/**
 * TCK-3028 (ADR-0141 § 1, § 2) — les pages de lieu `/places/{ville}[/{quartier}][/{contrat}[/{type}]]` :
 * leurs segments, leurs chemins, la lecture d'un chemin demandé et la correspondance avec la recherche
 * publique et les anciennes URL `/properties?city=…`.
 *
 * Module PUR (ni React, ni zod, ni `next/*`) : le proxy l'importe.
 *
 * ⚠ **Aucun seuil d'indexation ici.** Ce qui s'indexe est décidé par l'API (`indexable`,
 * `indexable_facets`, `App\Services\Places\IndexationDuLieu`) et seulement lu par le front : un `>= 5`
 * recopié divergerait le jour où le seuil bouge, et la page dirait `index` à ce que le sitemap tait.
 */

import type { Locale } from '@/i18n/config';

/** Les segments de contrat, dans l'ordre de l'ADR-0141 § 2 — ils priment sur un slug de quartier. */
export const CONTRATS_DE_LIEU = ['rent', 'sale', 'short-stay'] as const;
export type ContratDeLieu = (typeof CONTRATS_DE_LIEU)[number];

/** Les types regroupés (segment → `PropertyType` réunis), ADR-0141 § 2 ; `CompteursDuLieu::typesRegroupes()`. */
export const TYPES_REGROUPES = {
  apartment: ['apartment', 'studio'],
  room: ['room'],
  house: ['house', 'villa'],
  land: ['land'],
  commercial: ['office', 'shop'],
} as const satisfies Record<string, readonly string[]>;
export type TypeRegroupe = keyof typeof TYPES_REGROUPES;
export const SEGMENTS_DE_TYPE = Object.keys(TYPES_REGROUPES) as TypeRegroupe[];

/** Un slug public du référentiel, tel que la route de l'API l'accepte (`[a-z0-9-]{1,200}`). */
const SLUG = /^[a-z0-9-]{1,200}$/;

export function estContrat(segment: string): segment is ContratDeLieu {
  return (CONTRATS_DE_LIEU as readonly string[]).includes(segment);
}

export function estTypeRegroupe(segment: string): segment is TypeRegroupe {
  return Object.hasOwn(TYPES_REGROUPES, segment);
}

/** Ce qu'un chemin de lieu désigne. `quartier` absent : la ville. */
export type CheminDeLieu = {
  readonly ville: string;
  readonly quartier?: string;
  readonly contrat?: ContratDeLieu;
  readonly type?: TypeRegroupe;
};

/**
 * Le chemin d'un lieu, SANS langue : `/places/dakar`, `/places/dakar/mermoz/rent/apartment`. Les slugs sont
 * ceux de l'API (minuscules, chiffres, tirets) : rien à encoder, mais on encode quand même — un slug qui
 * sortirait de la forme ne doit pas produire un chemin à deux segments.
 */
export function cheminDuLieu({ ville, quartier, contrat, type }: CheminDeLieu): string {
  const segments = ['places', ville];
  if (quartier) segments.push(quartier);
  if (contrat) {
    segments.push(contrat);
    if (type) segments.push(type);
  }
  return `/${segments.map(encodeURIComponent).join('/')}`;
}

/**
 * Lit les segments d'un chemin de lieu (`[ville, ...reste]`). `null` : la forme n'existe pas — 404 sans
 * interroger l'API. Un segment de contrat l'emporte sur un slug de quartier (ADR-0141 § 1 : un quartier
 * dont le slug vaudrait `rent` est servi sous `rent-quartier`).
 */
export function lireCheminDeLieu(ville: string, reste: readonly string[]): CheminDeLieu | null {
  if (!SLUG.test(ville) || reste.length > 3 || reste.some((s) => !SLUG.test(s))) return null;
  const [a, b, c] = reste;
  if (a === undefined) return { ville };
  if (estContrat(a)) {
    if (c !== undefined) return null;
    if (b === undefined) return { ville, contrat: a };
    return estTypeRegroupe(b) ? { ville, contrat: a, type: b } : null;
  }
  if (b === undefined) return { ville, quartier: a };
  if (!estContrat(b)) return null;
  if (c === undefined) return { ville, quartier: a, contrat: b };
  return estTypeRegroupe(c) ? { ville, quartier: a, contrat: b, type: c } : null;
}

// ─── Ce que sert l'API (TCK-3026, `PublicPlaceController`) ────────────────────────────────────────

export type CompteursDeContrat = { readonly total: number; readonly types: Readonly<Record<TypeRegroupe, number>> };
export type CompteursDuLieu = {
  readonly total: number;
  readonly contracts: Readonly<Record<ContratDeLieu, CompteursDeContrat>>;
};
export type FacetteIndexable = { readonly contract: ContratDeLieu; readonly type: TypeRegroupe | null; readonly count: number };

/** Le texte PUBLIÉ d'un lieu (`PlaceTextResource`) : relu, signé. */
export type TexteDuLieu = {
  readonly locale: string;
  readonly intro: string | null;
  readonly body: string;
  readonly author_name: string | null;
  /** TCK-3132 — la signature est celle de la rédaction (`PlaceText::signeParLaRedaction()`), pas d'une personne. */
  readonly signed_by_editorial_team: boolean;
  readonly reviewed_by: string | null;
  readonly reviewed_at: string | null;
  readonly published_at: string | null;
  readonly updated_at: string | null;
};

export type QuartierDeLaVille = {
  readonly id: number;
  readonly name: string;
  readonly slug: string;
  readonly photo: string | null;
  readonly counts: CompteursDuLieu;
  readonly indexable: boolean;
};

export type AgenceDuLieu = {
  readonly id: number;
  readonly slug: string;
  readonly name: string;
  readonly logo_url: string | null;
  /** TCK-3028 (suite) — un champ, comme l'annuaire, plus un filtre : l'écusson ne se pose que s'il est vrai. */
  readonly is_verified: boolean;
  readonly listings_count: number;
};

export type LieuDto = {
  readonly type: 'city' | 'neighborhood';
  readonly id: number;
  readonly name: string;
  readonly slug: string;
  readonly city: { readonly name: string; readonly slug: string } | null;
  readonly region: { readonly name: string; readonly slug: string };
  readonly latitude: number | null;
  readonly longitude: number | null;
  readonly photo: string | null;
  readonly counts: CompteursDuLieu;
  readonly indexable: boolean;
  readonly indexable_facets: readonly FacetteIndexable[];
  readonly text: TexteDuLieu | null;
  readonly neighborhoods: readonly QuartierDeLaVille[] | null;
  readonly agencies: readonly AgenceDuLieu[];
  /** Quartier fusionné : le chemin de sa cible (le corps est déjà celui de la cible). */
  readonly canonical: { readonly city: string; readonly neighborhood: string } | null;
};

/** Une entrée de `GET /api/public/places` : un lieu indexable et ses facettes indexables. */
export type LieuDuSitemap = {
  readonly type: 'city' | 'neighborhood';
  readonly city: string;
  readonly neighborhood: string | null;
  readonly text_locales: readonly string[];
  /** TCK-3124 — les langues où la page DU LIEU est indexable, jugées par l'API ; les facettes les ont toutes. */
  readonly indexable_locales: readonly Locale[];
  readonly listings_count: number;
  readonly lastmod: string | null;
  readonly indexable_facets: readonly FacetteIndexable[];
};

/**
 * La page demandée est-elle INDEXABLE ? La page du lieu : `indexable` ; une page à facettes : la facette est
 * dans `indexable_facets`. Lu, jamais recalculé (cf. l'en-tête).
 */
export function pageIndexable(
  lieu: Pick<LieuDto, 'indexable' | 'indexable_facets'>,
  contrat?: ContratDeLieu,
  type?: TypeRegroupe,
): boolean {
  if (!contrat) return lieu.indexable;
  return lieu.indexable_facets.some((f) => f.contract === contrat && (f.type ?? null) === (type ?? null));
}

/** Le nombre d'annonces EN LIGNE de la page selon les compteurs de l'API (jamais le total de la recherche). */
export function compteDeLaPage(counts: CompteursDuLieu, contrat?: ContratDeLieu, type?: TypeRegroupe): number {
  if (!contrat) return counts.total;
  const c = counts.contracts[contrat];
  if (!c) return 0;
  return type ? (c.types[type] ?? 0) : c.total;
}

// ─── Les libellés d'une page ─────────────────────────────────────────────────────────────────────

/** La clé i18n d'un contrat (`short-stay` n'est pas un identifiant de clé). */
export const CLE_DE_CONTRAT: Record<ContratDeLieu, string> = { rent: 'rent', sale: 'sale', 'short-stay': 'shortStay' };

/** « Appartements à louer à Mermoz » : la clé du titre d'une page selon sa facette. */
export function cleDuTitre(contrat?: ContratDeLieu, type?: TypeRegroupe): string {
  if (!contrat) return 'heading.none';
  return `heading.${CLE_DE_CONTRAT[contrat]}.${type ?? 'all'}`;
}

/** Le lieu d'une page, nommé pour un titre : « Mermoz » ; « Mermoz, Dakar » quand `avecVille`. */
export function nomDuLieu(lieu: Pick<LieuDto, 'type' | 'name' | 'city'>, avecVille = false): string {
  return avecVille && lieu.type === 'neighborhood' && lieu.city ? `${lieu.name}, ${lieu.city.name}` : lieu.name;
}

// ─── La recherche publique des annonces du lieu ───────────────────────────────────────────────────

/** Combien d'annonces une page de lieu montre par page. */
export const ANNONCES_PAR_PAGE = 24;

/**
 * Les paramètres de `GET /public/properties/search` pour les annonces d'une page de lieu.
 *
 * TCK-3028 (suite) — la liste contient EXACTEMENT les biens que le compteur de la page compte
 * (`App\Services\Places\CompteursDuLieu`), parce qu'elle se dit dans son vocabulaire :
 * - le lieu par ses SLUGS publics (`place_city`, `place_neighborhood`), que l'API résout vers l'identifiant du
 *   référentiel — pas par ses noms : `city=Dakar` prenait aussi l'adresse non rattachée et l'homonyme d'une
 *   autre région, `location=` le quartier en texte libre ;
 * - le contrat par son segment (`place_contract=rent|short-stay|sale`) : `/rent` est mensuel, annuel OU sans
 *   période, `/short-stay` journalier OU hebdomadaire — ce que `contract_type` + `rent_period` (une seule
 *   valeur, jamais « sans période ») ne savaient pas dire ;
 * - le type regroupé par ses membres (`type=apartment,studio`), comme le compteur.
 * - `placements=false` : une page de lieu n'est pas une recherche du visiteur. Sans emplacement sponsorisé,
 *   l'API ne lui émet aucun jeton de journal (`SearchJournal::token`), et la réponse entre dans le cache
 *   PARTAGÉ (`rechercheMiseEnCommun`, TCK-3019) au lieu d'être rendue pour chaque robot.
 */
export function rechercheDuLieu(chemin: CheminDeLieu, page: number): URLSearchParams {
  const p = new URLSearchParams();
  p.set('place_city', chemin.ville);
  if (chemin.quartier) p.set('place_neighborhood', chemin.quartier);
  if (chemin.contrat) p.set('place_contract', chemin.contrat);
  if (chemin.contrat && chemin.type) p.set('type', TYPES_REGROUPES[chemin.type].join(','));
  p.set('placements', 'false');
  p.set('per_page', String(ANNONCES_PAR_PAGE));
  if (page > 1) p.set('page', String(page));
  // Une clé TRIÉE : deux appelants qui décrivent la même requête partagent la mémoïsation.
  p.sort();
  return p;
}

// ─── Les anciennes URL `/properties?city=…` ──────────────────────────────────────────────────────

/** Les seules clés qu'une ancienne URL de lieu peut porter pour être redirigée (ADR-0141 § 1). */
const CLES_DE_LIEU = new Set(['city', 'location', 'contract_type', 'type']);

/** Le type de bien → son groupe ; un type hors des cinq groupes n'a pas de chemin. */
export function groupeDuType(type: string): TypeRegroupe | null {
  for (const [groupe, membres] of Object.entries(TYPES_REGROUPES)) {
    if ((membres as readonly string[]).includes(type)) return groupe as TypeRegroupe;
  }
  return null;
}

/** Ce qu'une ancienne URL de liste désigne comme lieu : des NOMS, et la facette. */
export type AncienLieu = {
  readonly ville: string;
  readonly quartier: string | null;
  readonly contrat?: ContratDeLieu;
  readonly type?: TypeRegroupe;
};

/**
 * L'ancienne URL désigne-t-elle EXACTEMENT un lieu (redirigeable en 301) ? `null` dès qu'elle porte autre
 * chose — un autre filtre, `page`, `sort`, une valeur répétée, `type` sans `contract_type`, un type hors des
 * cinq groupes, une liste de types : elle reste alors sur `/properties`.
 */
export function ancienLieuRedirigeable(params: URLSearchParams): AncienLieu | null {
  const cles = [...params.keys()];
  if (cles.some((c) => !CLES_DE_LIEU.has(c))) return null;
  if (new Set(cles).size !== cles.length) return null;
  const valeur = (cle: string) => {
    const v = params.get(cle);
    return v === null ? null : v.trim();
  };
  const ville = valeur('city');
  if (!ville) return null;
  const quartier = valeur('location');
  if (quartier === '') return null;

  const contratBrut = valeur('contract_type');
  const typeBrut = valeur('type');
  if (contratBrut === null && typeBrut !== null) return null;
  if (contratBrut !== null && contratBrut !== 'rent' && contratBrut !== 'sale') return null;
  let type: TypeRegroupe | undefined;
  if (typeBrut !== null) {
    const groupe = groupeDuType(typeBrut.toLowerCase());
    if (!groupe) return null;
    type = groupe;
  }
  return {
    ville,
    quartier,
    ...(contratBrut ? { contrat: contratBrut as ContratDeLieu } : {}),
    ...(type ? { type } : {}),
  };
}

/** Le repli d'un nom pour comparer deux graphies : casse, accents, ligatures, espaces. */
export function replieNom(nom: string): string {
  return nom
    .toLocaleLowerCase('fr')
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Le slug DEVINÉ d'un nom (`Sacré-Cœur` → `sacre-coeur`) : une hypothèse que l'API confirme ou non. */
export function slugDeNom(nom: string): string {
  return replieNom(nom).replace(/ /g, '-');
}

/**
 * Le chemin d'un lieu donné par ses NOMS, à partir de la réponse de l'API pour la ville (`show`). `null` si
 * la ville répondue n'est pas celle nommée (homonyme suffixé de sa région, slug deviné à tort) ou si le
 * quartier n'est pas parmi ses quartiers approuvés.
 */
export function cheminDepuisLaVille(
  ville: Pick<LieuDto, 'name' | 'slug' | 'neighborhoods'>,
  noms: { readonly ville: string; readonly quartier?: string | null },
): { readonly ville: string; readonly quartier?: string } | null {
  if (replieNom(ville.name) !== replieNom(noms.ville)) return null;
  if (!noms.quartier) return { ville: ville.slug };
  const cle = replieNom(noms.quartier);
  const trouve = (ville.neighborhoods ?? []).find((q) => replieNom(q.name) === cle);
  return trouve ? { ville: ville.slug, quartier: trouve.slug } : null;
}
