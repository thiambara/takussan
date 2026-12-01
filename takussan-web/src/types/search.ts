import type { Locale } from '@/i18n/config';
import { formatDate } from '@/lib/format';
import { estUnJourDeLApi } from '@/lib/jour-de-l-api';
import { formatPrice } from '@/lib/utils';

export type SuggestCity = {
  label: string;
  slug?: string;
  count: number;
};

export type SuggestNeighborhood = {
  label: string;
  city: string;
  slug?: string;
  count: number;
};

export type SuggestPropertyType = {
  label: string;
  value: string;
  count: number;
};

export type ContractType = 'sale' | 'rent';
export type RentPeriod = 'daily' | 'weekly' | 'monthly' | 'yearly';

/**
 * TCK-2474 / TCK-2475 — des critères de recherche tels que l'API les rend : les PARAMÈTRES D'URL de
 * la liste (`type`, `bedrooms`, `city`, `location`…). Jamais lus tels quels : ils repassent par
 * `SEARCH_FILTER_KEYS` (`@/lib/suggestions-de-recherche`). Aucun libellé : le front les traduit.
 */
export type CriteresDeSuggestion = Readonly<
  Record<string, string | number | boolean | readonly (string | number)[] | null>
>;

/** La saisie comprise : ses critères, ses morceaux dans l'ordre tapé, le texte restant, son compte. */
export type SuggestInterpretation = {
  criteria: CriteresDeSuggestion;
  parts: { key: string; value: unknown; from: number; to: number }[];
  residue: string | null;
  /**
   * Le total EXACT de la liste sous ces paramètres. ⚠ Sous un résidu de plusieurs mots, la liste
   * peut s'élargir (ADR-0024) et rendre des biens alors que ce compte vaut 0 : 0 n'est donc pas
   * présenté comme une impasse (décision de la session, TCK-2475).
   */
  count: number;
  /**
   * Revue adverse du 2026-11-04 (défaut n° 9) — la liste s'élargira-t-elle sous ce compte nul (ADR-0024) ? Facultatif :
   * absent, le front compte les mots distincts du résidu (`laListeSElargira`).
   */
  widens?: boolean;
  /**
   * TCK-2496 — sous un compte NUL seulement : au plus trois critères de la saisie dont le retrait rend
   * des biens, `key` étant le paramètre de la liste (`type`, `location`…) ou `q` pour le texte
   * incompris, triés par compte décroissant. Facultatif : une API antérieure ne le rend pas (TCK-2497).
   */
  relaxations?: { key: string; count: number }[];
};

/** Une recherche fréquente (`completions`, `popular`). `text` peut être vide : critères seuls. */
export type SuggestRecherche = { text: string; criteria: CriteresDeSuggestion; count: number };

export type SuggestPlace = {
  kind: 'city' | 'neighborhood';
  label: string;
  city: string | null;
  count: number;
  criteria: CriteresDeSuggestion;
};

export type SuggestPreview = {
  id: number;
  slug: string;
  title: string;
  price: number | null;
  rent_period: RentPeriod | null;
  contract_type: ContractType | null;
  neighborhood: string | null;
  city: string | null;
  photo_url: string | null;
};

export type SuggestResponse = {
  data: {
    /**
     * Les clés de TCK-2474 sont optionnelles : une API d'un déploiement antérieur ne les rend pas,
     * et leur absence se lit « rien à proposer » (même raison que `BlocDeRecherche`).
     */
    interpretation?: SuggestInterpretation | null;
    completions?: SuggestRecherche[];
    popular?: SuggestRecherche[];
    places?: SuggestPlace[];
    previews?: SuggestPreview[];
    /** Anciennes clés de `SuggestService` : le front ne lit plus que `property_types` (TCK-2475). */
    cities?: SuggestCity[];
    neighborhoods?: SuggestNeighborhood[];
    property_types: SuggestPropertyType[];
  };
};
/**
 * ⚠ `distance` n'est PAS un tri comme les autres : il exige une origine (`lat` + `lng`), et le
 * serveur rend **422** s'il ne l'a pas (`SearchPublicPropertyRequest::rules()`, TCK-346). Ce
 * couplage est tenu par `normaliserGeo()` (`hooks/useSearch.ts`) et par le fait que
 * `SearchToolbar` ne propose l'option que lorsqu'un point existe.
 */
export type SortValue = 'relevance' | 'price_asc' | 'price_desc' | 'created_desc' | 'distance';

export type Traducteur = (cle: string, valeurs?: Record<string, string | number>) => string;

/**
 * Les quatre espaces de noms next-intl dont un libellé de filtre a besoin.
 *
 * La table ci-dessous est un module : `useTranslations` n'y est pas appelable. Le patron du
 * dépôt (TCK-286) veut que la donnée porte une CLÉ et que le rendu la résolve — ici la « donnée »
 * est une fonction par filtre, à qui le rendu passe ses traducteurs.
 */
export type TraducteursDeFiltre = {
  /** `useTranslations('search')` — les libellés vivent sous `tags.*`. */
  readonly tags: Traducteur;
  /** `useTranslations('property.types')` */
  readonly types: Traducteur;
  /** `useTranslations('property.contractTypes')` */
  readonly contract: Traducteur;
  /** `useTranslations('property.rentPeriods')` */
  readonly periods: Traducteur;
  /**
   * `useTranslations('property.titleTypes')` — TCK-491.
   *
   * Le MÊME vocabulaire que le parcours de publication (`PROPERTY_ENUM_NAMESPACES.titleType`),
   * tenu aligné sur `lang/<locale>/properties.php` par `property-labels.parity.test.ts`. Aucune
   * seconde table de libellés : c'est la contrainte 1 du ticket.
   */
  readonly titleTypes: Traducteur;
  /**
   * `useTranslations('property.conditions')` — TCK-508. Même vocabulaire que le formulaire
   * (`PROPERTY_ENUM_NAMESPACES.condition`) et que le badge des cartes : aucune seconde table.
   */
  readonly conditions: Traducteur;
  /**
   * TCK-633 (lot E) — le libellé d'un équipement connu par son NOM (`libelleEquipementParNom`) :
   * traduit pour le catalogue, tel quel pour un équipement d'annonceur. Absent, le nom s'affiche tel
   * quel — c'est le cas d'un consommateur qui ne l'a pas encore branché.
   */
  readonly equipement?: (nom: string) => string;
  /**
   * P06.05 / TCK-721 — la langue de l'écran, pour les puces qui FORMATENT une valeur (la date de
   * `available_from`). La table est un module : sans ce champ, elle n'a pas de locale sous la main
   * et son auteur écrit un littéral — c'est ce qui figeait `'fr-SN'` ici. Obligatoire, pour que
   * le prochain consommateur ne puisse pas l'oublier sans que `tsc` le dise.
   */
  readonly locale: Locale;
};

type CleCommune<V> = {
  /**
   * Les paramètres d'URL que cette clé POSSÈDE, le premier étant celui qu'on écrit.
   *
   * ⚠ `q` en possède DEUX (`q` et `search`). C'était le correctif de TCK-335 à `removeFilter`,
   * écrit en dur dans le hook (`if (key === 'q') params.delete('search')`) : la puce était
   * irrémovable sur `/properties?search=villa`, qu'un lien externe ou hérité suffit à atteindre.
   * Sans ce champ, ce correctif resterait la seule liste de clés à vivre hors de la table —
   * exactement la forme de dette que TCK-340 ferme.
   */
  readonly params: readonly [string, ...string[]];
  /** Lit la valeur depuis l'URL, ou `undefined` si la clé n'y est pas (ou n'y est pas lisible). */
  lire(sp: URLSearchParams): V | undefined;
  /** Sérialise pour l'URL. `undefined` ou `''` = ne rien écrire. */
  ecrire(v: V): string | undefined;
};

/**
 * Une clé qui FILTRE : elle restreint le jeu de résultats, donc elle doit être visible et
 * retirable — d'où le libellé, obligatoire par le typage.
 */
export type CleFiltre<V> = CleCommune<V> & { readonly role: 'filtre' } & (
  | {
      libelle(v: V, trads: TraducteursDeFiltre): string;
      /**
       * Clés multi-valuées : une puce par valeur, chacune retirable seule. `type` est la seule
       * aujourd'hui. La sous-clé est ce que `onRemoveFilter` reçoit en second argument.
       */
      eclater?(v: V): readonly { readonly sousCle: string; readonly valeur: V }[];
      readonly agregeeDans?: undefined;
    }
  | {
      /**
       * TCK-346 — l'INVERSE d'`eclater` : plusieurs clés, UNE puce.
       *
       * `eclater` fait rendre plusieurs puces à une clé ; `agregeeDans` fait rendre UNE puce à
       * plusieurs clés. C'est ce dont `lat` / `lng` / `radius_km` ont besoin : trois paramètres
       * que le serveur valide séparément mais qui ne forment qu'un seul geste — « autour de ce
       * point, à tant de kilomètres ». Trois puces indépendantes seraient pires que muettes :
       * retirer `lat` seule laisse `lng` + `radius_km`, c'est-à-dire un **422 fabriqué par
       * l'interface elle-même** (`required_with:lat`).
       *
       * Une clé agrégée n'a donc pas de libellé propre, n'est pas comptée séparément, et n'est
       * jamais retirée seule : `removeFilter` remonte à l'agrégateur.
       *
       * ⚠ Typé `string` et non `CleDeRechercheNom` : ce nom-là est DÉRIVÉ de la table, l'y
       * référencer serait circulaire. L'invariant qui rend le mécanisme sûr —
       * *l'agrégateur existe, porte un libellé, et ses `params` couvrent ceux de la clé
       * agrégée* — est donc vérifié à l'exécution par `search-filters.parity.test.ts`, et
       * c'est LUI qui garantit qu'aucune clé n'est appliquée sans être retirable.
       */
      readonly agregeeDans: string;
    }
);

/**
 * Une clé de CONTRÔLE : elle pilote la requête sans rien restreindre (tri, pagination).
 *
 * ⚠ C'est une sortie de secours d'un mot, et elle est dangereuse : un filtre déclaré ici
 * devient actif, invisible et non retirable — PIRE que l'état d'avant TCK-340, où une clé
 * sans libellé rendait au moins sa valeur brute. Le typage ne peut pas l'empêcher (les deux
 * formes sont valides) : c'est `search-filters.parity.test.ts` qui la garde à l'exécution,
 * contre les règles PHP et contre une liste écrite à la main.
 */
export type CleControle<V> = CleCommune<V> & { readonly role: 'controle' };

export type CleDeRecherche<V> = CleFiltre<V> | CleControle<V>;

// ─── Petits lecteurs, au comportement IDENTIQUE à celui d'avant TCK-340 ──────────────────────

/** `''` est conservé tel quel : les consommateurs le traitent comme « absent » (`v !== ''`). */
function litTexte(sp: URLSearchParams, nom: string): string | undefined {
  return sp.get(nom) ?? undefined;
}

function litNombre(sp: URLSearchParams, nom: string): number | undefined {
  const v = sp.get(nom);
  return v ? Number(v) : undefined;
}

/**
 * Comme {@link litNombre}, mais **`0` est une valeur**, pas une absence — TCK-346.
 *
 * `litNombre` teste la chaîne (`v ? … : undefined`) : `?lat=0` y devient `undefined`. Or
 * l'équateur et le méridien de Greenwich sont des coordonnées parfaitement valides, et le
 * chantier backend a payé exactement ce défaut de l'autre côté (`! empty()` désactivait le
 * filtre en silence sur `lat/lng = 0`, corrigé en `is_numeric()`). Le reproduire ici aurait
 * rendu le front muet là où le serveur, lui, filtre.
 */
function litCoordonnee(sp: URLSearchParams, nom: string): number | undefined {
  const brut = sp.get(nom);
  if (brut === null || brut.trim() === '') return undefined;
  const n = Number(brut);
  return Number.isFinite(n) ? n : undefined;
}

/** `true`/`false` si la valeur est reconnue, `undefined` sinon (paramètre absent ou illisible). */
export function booleenDUrl(brut: string | null): boolean | undefined {
  if (brut === 'true' || brut === '1') return true;
  if (brut === 'false' || brut === '0') return false;
  return undefined;
}

/**
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * LA table — TCK-340
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 *
 * Elle remplace **douze** énumérations de clés de filtre dispersées dans le front (le ticket en
 * annonçait onze et en listait treize ; `criteriaToQueryString` n'en était pas une, elle est
 * entièrement générique). Sept étaient en accord PARFAIT depuis TCK-335 — c'est-à-dire qu'elles
 * n'avaient rien à corriger, seulement à ne plus pouvoir diverger. Les trois qui avaient
 * réellement dérivé sont `mapFilters`, `humaniseCriteria` et `suggestName`.
 *
 * `satisfies Record<string, CleDeRecherche<unknown>>` fait l'essentiel :
 * **ajouter une clé `role: 'filtre'` sans `libelle` est une erreur de compilation.**
 *
 * ⚠ La borne ne peut PAS être `CleDeRecherche<never>` : `lire()` rend `V | undefined`, donc
 * `V` y est covariant et `CleFiltre<string>` n'est pas assignable à `CleFiltre<never>` (TS2322).
 * `unknown` marche parce que la covariance de `lire()` y est satisfaite, et parce que `ecrire()`
 * et `libelle()` sont déclarées en syntaxe de MÉTHODE — bivariante — et non en propriété-flèche,
 * qui serait contravariante sous `strictFunctionTypes` et rejetterait la table entière.
 */
export const SEARCH_FILTER_KEYS = {
  q: {
    role: 'filtre',
    params: ['q', 'search'],
    lire: (sp: URLSearchParams) => litTexte(sp, 'q') ?? litTexte(sp, 'search'),
    ecrire: (v: string) => v,
    libelle: (v: string) => `"${v}"`,
  },
  location: {
    role: 'filtre',
    params: ['location'],
    lire: (sp: URLSearchParams) => litTexte(sp, 'location'),
    ecrire: (v: string) => v,
    libelle: (v: string, t: TraducteursDeFiltre) => t.tags('tags.quarter', { value: v }),
  },
  city: {
    role: 'filtre',
    // TCK-635 — la ville possède sa région : retirer la puce « Dinguiraye » retire aussi `region`,
    // qui n'aurait plus rien à départager.
    params: ['city', 'region'],
    lire: (sp: URLSearchParams) => litTexte(sp, 'city'),
    ecrire: (v: string) => v,
    libelle: (v: string) => v,
  },
  /**
   * P185.02 (TCK-2061) — les villes du profil (`criteria.cities`, TCK-136), en OU côté serveur
   * comme l'alerte les lit (TCK-599). Liste à virgules dans l'URL, comme `type` ; une puce par
   * ville, retirable seule. Aucun contrôle du panneau ne l'écrit : seul le profil la pose.
   */
  cities: {
    role: 'filtre',
    params: ['cities'],
    lire: (sp: URLSearchParams) => {
      const villes = (litTexte(sp, 'cities') ?? '').split(',').map((v) => v.trim()).filter(Boolean);
      return villes.length > 0 ? villes : undefined;
    },
    ecrire: (v: string[]) => v.join(','),
    libelle: (v: string[]) => v.join(', '),
    eclater: (v: string[]) => v.map((x) => ({ sousCle: x, valeur: [x] })),
  },
  /**
   * TCK-2607 — plusieurs quartiers, en OU côté serveur, chacun résolu comme `location`. Liste à
   * virgules dans l'URL, comme `cities` ; une puce par quartier, retirable seule (l'URL accepte
   * un seul quartier restant). Écrite par l'orientation du chercheur et le lien d'une alerte.
   */
  locations: {
    role: 'filtre',
    params: ['locations'],
    lire: (sp: URLSearchParams) => {
      const quartiers = (litTexte(sp, 'locations') ?? '').split(',').map((v) => v.trim()).filter(Boolean);
      return quartiers.length > 0 ? quartiers : undefined;
    },
    ecrire: (v: string[]) => v.join(','),
    libelle: (v: string[], t: TraducteursDeFiltre) =>
      v.map((x) => t.tags('tags.quarter', { value: x })).join(', '),
    eclater: (v: string[]) => v.map((x) => ({ sousCle: x, valeur: [x] })),
  },
  /**
   * TCK-635 (ADR-0062 §8) — la région d'une ville HOMONYME : Dinguiraye est à Diourbel et à Kolda,
   * Missirah à Diourbel et à Tambacounda, Vélingara à Matam et à Kolda. Le sélecteur de ville ne
   * l'écrit que pour ces villes-là ; partout ailleurs l'URL reste `city=Thiès`.
   *
   * Pas de puce propre : elle précise la ville, elle ne filtre pas à côté d'elle (`agregeeDans`,
   * le mécanisme de `lat`/`lng` sous `radius_km`).
   */
  region: {
    role: 'filtre',
    params: ['region'],
    lire: (sp: URLSearchParams) => litTexte(sp, 'region'),
    ecrire: (v: string) => v,
    agregeeDans: 'city',
  },
  /**
   * ─── Le rayon, et le point qui lui sert d'origine (TCK-346, ADR-0023) ──────────────────
   *
   * **Une seule puce pour trois paramètres.** `radius_km` porte le libellé et POSSÈDE les trois
   * paramètres d'URL : retirer la puce retire le rayon *et* le point, d'un seul geste. C'est le
   * même mécanisme que `q`, qui possède `search` depuis TCK-335 — ici il sert à empêcher un
   * 422 plutôt qu'une puce irrémovable.
   *
   * ⚠ L'unité est le KILOMÈTRE de bout en bout côté front : c'est
   * `PropertySearchService` qui convertit en mètres pour `_geoRadius`, et nulle part ailleurs.
   */
  radius_km: {
    role: 'filtre',
    params: ['radius_km', 'lat', 'lng'],
    lire: (sp: URLSearchParams) => litCoordonnee(sp, 'radius_km'),
    ecrire: (v: number) => String(v),
    libelle: (v: number, t: TraducteursDeFiltre) => t.tags('tags.radius', { km: String(v) }),
  },
  lat: {
    role: 'filtre',
    params: ['lat'],
    lire: (sp: URLSearchParams) => litCoordonnee(sp, 'lat'),
    ecrire: (v: number) => String(v),
    agregeeDans: 'radius_km',
  },
  lng: {
    role: 'filtre',
    params: ['lng'],
    lire: (sp: URLSearchParams) => litCoordonnee(sp, 'lng'),
    ecrire: (v: number) => String(v),
    agregeeDans: 'radius_km',
  },
  contract_type: {
    role: 'filtre',
    params: ['contract_type'],
    lire: (sp: URLSearchParams) => litTexte(sp, 'contract_type') as ContractType | undefined,
    ecrire: (v: ContractType) => v,
    // TCK-552 — le mot de la pastille des CARTES (`ContractTypeChip` : « En location »), et non plus
    // « Location » : la même page écrivait les deux pour la même notion (P8). La pastille est posée
    // sur toutes les cartes du site, la puce n'existe qu'ici — c'est la puce qui s'aligne.
    libelle: (v: ContractType, t: TraducteursDeFiltre) => t.contract(v === 'sale' ? 'saleLong' : 'rentLong'),
  },
  type: {
    role: 'filtre',
    params: ['type'],
    lire: (sp: URLSearchParams) => {
      const brut = litTexte(sp, 'type');
      return brut ? brut.split(',').filter(Boolean) : undefined;
    },
    ecrire: (v: string[]) => v.join(','),
    libelle: (v: string[], t: TraducteursDeFiltre) => v.map((x) => t.types(x)).join(', '),
    eclater: (v: string[]) => v.map((x) => ({ sousCle: x, valeur: [x] })),
  },
  rent_period: {
    role: 'filtre',
    params: ['rent_period'],
    lire: (sp: URLSearchParams) => litTexte(sp, 'rent_period') as RentPeriod | undefined,
    ecrire: (v: RentPeriod) => v,
    libelle: (v: RentPeriod, t: TraducteursDeFiltre) => t.periods(v),
  },
  price_min: {
    role: 'filtre',
    params: ['price_min'],
    lire: (sp: URLSearchParams) => litNombre(sp, 'price_min'),
    ecrire: (v: number | boolean) => String(v),
    // TCK-552 — le montant passe par `formatPrice`, la fonction des CARTES : la puce écrivait
    // « 2 000 000 FCFA » quand chaque carte de la même page écrit « 2 000 000 F CFA ». La devise
    // n'est plus dans le gabarit (`≥ {value}`) : une seule fonction l'écrit, partout.
    // TCK-347 — et dans la langue de l'écran (`t.locale`), comme les cartes.
    libelle: (v: number, t: TraducteursDeFiltre) => t.tags('tags.priceMin', { value: formatPrice(Number(v), 'XOF', t.locale) }),
  },
  price_max: {
    role: 'filtre',
    params: ['price_max'],
    lire: (sp: URLSearchParams) => litNombre(sp, 'price_max'),
    ecrire: (v: number | boolean) => String(v),
    libelle: (v: number, t: TraducteursDeFiltre) => t.tags('tags.priceMax', { value: formatPrice(Number(v), 'XOF', t.locale) }),
  },
  bedrooms: {
    role: 'filtre',
    params: ['bedrooms'],
    lire: (sp: URLSearchParams) => litNombre(sp, 'bedrooms'),
    ecrire: (v: number | boolean) => String(v),
    // TCK-633 — un MINIMUM côté API (`bedrooms >= n`) : la puce le dit.
    libelle: (v: number, t: TraducteursDeFiltre) => t.tags('filters.chips.bedroomsMin', { n: String(v) }),
  },
  bathrooms: {
    role: 'filtre',
    params: ['bathrooms'],
    lire: (sp: URLSearchParams) => litNombre(sp, 'bathrooms'),
    ecrire: (v: number | boolean) => String(v),
    libelle: (v: number, t: TraducteursDeFiltre) => t.tags('filters.chips.bathroomsMin', { n: String(v) }),
  },
  area_min: {
    role: 'filtre',
    params: ['area_min'],
    lire: (sp: URLSearchParams) => litNombre(sp, 'area_min'),
    ecrire: (v: number | boolean) => String(v),
    libelle: (v: number, t: TraducteursDeFiltre) => t.tags('tags.areaMin', { value: String(v) }),
  },
  area_max: {
    role: 'filtre',
    params: ['area_max'],
    lire: (sp: URLSearchParams) => litNombre(sp, 'area_max'),
    ecrire: (v: number | boolean) => String(v),
    libelle: (v: number, t: TraducteursDeFiltre) => t.tags('tags.areaMax', { value: String(v) }),
  },
  furnished: {
    role: 'filtre',
    params: ['furnished'],
    // TCK-335 — l'URL peut porter `1`/`0` aussi bien que `true`/`false` : le backend accepte
    // les deux depuis que `furnished` a cessé de rendre 422. Ne lire que `=== 'true'` faisait
    // afficher la puce « Non meublé » sur `?furnished=1`, une URL qui filtre POURTANT les biens
    // meublés — l'interface annonçait l'inverse de ce que le serveur appliquait.
    lire: (sp: URLSearchParams) => booleenDUrl(sp.get('furnished')),
    ecrire: (v: number | boolean) => String(v),
    libelle: (v: boolean, t: TraducteursDeFiltre) => t.tags(v ? 'tags.furnished' : 'tags.notFurnished'),
  },
  featured: {
    role: 'filtre',
    params: ['featured'],
    // `featured` est UNILATÉRAL côté serveur (aligné sur `PublicPropertyController::index()`) :
    // `featured=false` ne filtre rien. Le lire comme `false` ferait afficher une puce
    // « ★ En vedette » sur un résultat non filtré — la puce mentirait.
    lire: (sp: URLSearchParams) => (booleenDUrl(sp.get('featured')) === true ? true : undefined),
    ecrire: (v: number | boolean) => String(v),
    libelle: (_v: boolean, t: TraducteursDeFiltre) => t.tags('tags.featured'),
  },
  floor_number: {
    role: 'filtre',
    params: ['floor_number'],
    lire: (sp: URLSearchParams) => litNombre(sp, 'floor_number'),
    ecrire: (v: number | boolean) => String(v),
    // TCK-633 — « 2e étage et + » : un minimum, et le premier étage s'accorde à part en français.
    libelle: (v: number, t: TraducteursDeFiltre) => {
      const etage = Number(v);
      if (etage === 0) return t.tags('filters.chips.groundFloorMin');
      if (etage === 1) return t.tags('filters.chips.firstFloorMin');
      return t.tags('filters.chips.floorMin', { n: String(etage) });
    },
  },
  available_from: {
    role: 'filtre',
    params: ['available_from'],
    // TCK-2768 — un jour que l'API refuserait (422 : « 12/11/2026 », « 2026-02-30 »…) n'est pas lu : la
    // recherche ne le porte pas, et une recherche sauvegardée ne l'enregistre pas.
    lire: (sp: URLSearchParams) => {
      const jour = litTexte(sp, 'available_from');
      return jour !== undefined && estUnJourDeLApi(jour) ? jour : undefined;
    },
    ecrire: (v: string) => v,
    libelle: (v: string, t: TraducteursDeFiltre) =>
      t.tags('tags.availableFrom', {
        date: formatDate(String(v), t.locale, {
          dateStyle: undefined, day: '2-digit', month: 'short', year: 'numeric',
        }),
      }),
  },
  title_type: {
    role: 'filtre',
    params: ['title_type'],
    lire: (sp: URLSearchParams) => litTexte(sp, 'title_type'),
    ecrire: (v: string) => v,
    // La puce dit « Titre : Bail », pas `titre_foncier` : la valeur d'URL est un jeton d'enum,
    // le libellé vient du dictionnaire — comme pour `type` et `contract_type` — et le préfixe
    // nomme le critère, sans quoi « Bail » seul ne dit pas de quoi il est la réponse.
    libelle: (v: string, t: TraducteursDeFiltre) =>
      t.tags('tags.titleType', { value: t.titleTypes(String(v)) }),
  },
  /**
   * TCK-508 — multi-valuée comme `type` : `condition=new,off_plan` est un OU côté serveur. Une
   * puce par valeur, retirable seule. Pas de préfixe (« Neuf », pas « État : Neuf ») : chacun des
   * cinq mots dit seul de quoi il est la réponse, comme un type de bien.
   */
  condition: {
    role: 'filtre',
    params: ['condition'],
    lire: (sp: URLSearchParams) => {
      const brut = litTexte(sp, 'condition');
      return brut ? brut.split(',').filter(Boolean) : undefined;
    },
    ecrire: (v: string[]) => v.join(','),
    libelle: (v: string[], t: TraducteursDeFiltre) => v.map((x) => t.conditions(x)).join(', '),
    eclater: (v: string[]) => v.map((x) => ({ sousCle: x, valeur: [x] })),
  },
  tags: {
    role: 'filtre',
    params: ['tags'],
    lire: (sp: URLSearchParams) => litTexte(sp, 'tags'),
    ecrire: (v: string) => v,
    // TCK-633 — chaque nom de la liste à virgules passe par la traduction du catalogue.
    libelle: (v: string, t: TraducteursDeFiltre) => {
      const noms = v.split(',').map((nom) => nom.trim()).filter((nom) => nom !== '');
      return t.tags('tags.tags', { value: noms.map((nom) => t.equipement?.(nom) ?? nom).join(', ') });
    },
  },
  sort: {
    role: 'controle',
    params: ['sort'],
    lire: (sp: URLSearchParams) => litTexte(sp, 'sort') as SortValue | undefined,
    ecrire: (v: SortValue) => v,
  },
  page: {
    role: 'controle',
    params: ['page'],
    lire: (sp: URLSearchParams) => litNombre(sp, 'page'),
    ecrire: (v: number | boolean) => String(v),
  },
  per_page: {
    role: 'controle',
    params: ['per_page'],
    lire: (sp: URLSearchParams) => litNombre(sp, 'per_page'),
    ecrire: (v: number | boolean) => String(v),
  },
} satisfies Record<string, CleDeRecherche<unknown>>;

export type CleDeRechercheNom = keyof typeof SEARCH_FILTER_KEYS;

type ValeurDe<C> = C extends { lire(sp: URLSearchParams): infer V } ? Exclude<V, undefined> : never;

/**
 * DÉRIVÉ de la table, et non l'inverse — c'est le sens de la flèche qui fait tenir AC1.
 *
 * L'interface écrite à la main a vécu trois mois à côté de onze autres énumérations des mêmes
 * clés ; elle ne pouvait pas les tenir, et `searchFiltersSchema` avait déjà divergé en silence
 * (18 clés contre 20) sans qu'aucun consommateur ne puisse le signaler.
 */
export type SearchFilters = {
  -readonly [K in CleDeRechercheNom]?: ValeurDe<(typeof SEARCH_FILTER_KEYS)[K]>;
};

/** L'ordre de déclaration de la table, qui est aussi l'ordre des puces et des paramètres d'URL. */
export const CLES_DE_RECHERCHE = Object.keys(SEARCH_FILTER_KEYS) as CleDeRechercheNom[];

/**
 * La définition d'une clé, valeur EFFACÉE — la forme dont un consommateur qui itère a besoin.
 * Le typage précis reste dans la table ; l'assignabilité est prouvée par son `satisfies`.
 */
export function definitionDe(cle: CleDeRechercheNom): CleDeRecherche<unknown> {
  return SEARCH_FILTER_KEYS[cle] as CleDeRecherche<unknown>;
}

export function estControle(cle: CleDeRechercheNom): boolean {
  return SEARCH_FILTER_KEYS[cle].role === 'controle';
}

/**
 * Le PARAMÈTRE D'URL qu'une clé écrit — TCK-439.
 *
 * `filtersToParams` n'est pas le seul écrivain d'URL du front : la navbar en construit une à la
 * main, à partir des `searchParams` courants, parce qu'elle doit préserver les filtres déjà posés
 * par la barre latérale. Elle le faisait avec des LITTÉRAUX, et c'est là qu'elle a divergé
 * d'elle-même : le bouton loupe écrivait `params.set('q', …)` ligne 137, la puce de catégorie
 * `params.set('city', …)` ligne 163 — la MÊME saisie, deux filtres différents, vingt-six lignes
 * d'écart. Un texte libre parti en `city` ne rend rien, et le repli conjonctif de TCK-338, qui
 * raisonne sur les termes de `q`, ne pouvait ni l'élargir ni l'expliquer.
 *
 * Passer par cette fonction ne rend pas le choix de la clé automatique — il reste un choix — mais
 * il le rend TYPÉ : `parametreDe('citye')` ne compile pas, et le nom du paramètre ne peut plus
 * dériver de celui que la table déclare.
 */
export function parametreDe(cle: CleDeRechercheNom): string {
  return SEARCH_FILTER_KEYS[cle].params[0];
}

/**
 * Le nom de la clé dont la puce DÉCRIT celle-ci, ou `undefined` si elle porte sa propre puce.
 *
 * TCK-346 — trois consommateurs en dépendent, et chacun éviterait un défaut distinct :
 * `puceDeChaqueFiltreActif` (pas de puce muette « 14.6928 »), `countActiveFilters` (un rayon
 * autour d'un point compte pour UN filtre, pas trois) et `removeFilter` (le retrait remonte à
 * l'agrégateur, donc il est atomique).
 */
export function agregateurDe(cle: CleDeRechercheNom): CleDeRechercheNom | undefined {
  const def = SEARCH_FILTER_KEYS[cle] as CleDeRecherche<unknown>;
  if (def.role !== 'filtre') return undefined;
  const nom = 'agregeeDans' in def ? def.agregeeDans : undefined;
  return nom === undefined ? undefined : (nom as CleDeRechercheNom);
}

/** La fabrique de libellé d'une clé filtrante, ou `undefined` si elle est agrégée dans une autre. */
function libelleDe(
  def: CleFiltre<unknown>,
): ((v: unknown, trads: TraducteursDeFiltre) => string) | undefined {
  return 'libelle' in def ? def.libelle : undefined;
}

/** Les clés qui ne filtrent rien : ni comptées, ni affichées en puce, ni sauvegardées en critère. */
export const CLES_DE_CONTROLE: readonly CleDeRechercheNom[] = CLES_DE_RECHERCHE.filter(estControle);

export type PuceDeFiltre = {
  readonly cle: CleDeRechercheNom;
  readonly sousCle?: string;
  readonly libelle: string;
};

/**
 * Les libellés des filtres actifs — **l'unique** endroit du front qui les calcule.
 *
 * Sert les puces de `SearchToolbar` ET le résumé d'une recherche sauvegardée
 * (`useResumeDeCriteres`). La liste d'avant (`SavedSearchesList`, retirée par TCK-2738) en tenait
 * sa propre version : elle ne connaissait que six clés sur
 * dix-sept, rendait `furnished`, `featured`, `tags`, `location`, `rent_period`, `floor_number`
 * et `available_from` INVISIBLES dans le résumé, et écrivait « Vente » / « ch. » / « surface »
 * en français dur, hors next-intl (principe 5).
 */
export function puceDeChaqueFiltreActif(
  filtres: SearchFilters,
  trads: TraducteursDeFiltre,
): PuceDeFiltre[] {
  const puces: PuceDeFiltre[] = [];
  for (const cle of Object.keys(filtres) as CleDeRechercheNom[]) {
    const def = SEARCH_FILTER_KEYS[cle] as CleDeRecherche<unknown> | undefined;
    // Une clé inconnue de la table (critère sauvegardé d'une version antérieure, par exemple)
    // n'a pas de libellé sûr : on ne l'invente pas.
    if (!def || def.role !== 'filtre') continue;
    // TCK-346 — une clé agrégée n'a pas de puce PROPRE : elle est décrite par celle de son
    // agrégateur, qui possède aussi ses paramètres d'URL. Lui en donner une rendrait
    // « 14.6928 » à l'écran, et son retrait fabriquerait un 422.
    const libelle = libelleDe(def);
    if (!libelle) continue;
    const valeur = filtres[cle];
    if (valeur === undefined || valeur === null || valeur === '') continue;
    if (Array.isArray(valeur) && valeur.length === 0) continue;
    const eclater = 'eclater' in def ? def.eclater : undefined;
    const morceaux = eclater
      ? eclater(valeur)
      : [{ sousCle: undefined as string | undefined, valeur }];
    for (const m of morceaux) {
      puces.push({ cle, sousCle: m.sousCle, libelle: libelle(m.valeur, trads) });
    }
  }
  return puces;
}

/**
 * Les deux régimes de la recherche publique — {@link file://../../../docs/adr/0024-recherche-publique-conjonctive-avec-repli-nomme.md ADR-0024}.
 *
 * - `all` : régime nominal, un bien ne sort que s'il porte TOUS les termes utiles.
 * - `widened` : la conjonction a rendu 0, la requête a été rejouée en relâchant des termes.
 *   `data` et `meta` décrivent alors le résultat ÉLARGI — c'est-à-dire des biens qui
 *   ne répondent pas à la demande écrite.
 */
export type RegimeDeRecherche = 'all' | 'widened';

/**
 * Le bloc `search` de `GET /api/public/properties/search` (TCK-338).
 *
 * ⚠ **Optionnel dans {@link SearchResult}, et c'est délibéré.** Le champ est servi par le back
 * depuis TCK-338, mais la production appelle `api.takussan.com`, qui rend 404 (TCK-332) : le
 * front peut parfaitement recevoir une réponse d'un déploiement antérieur. Un type non optionnel
 * mentirait au compilateur, et l'absence se lirait alors comme un `strategy` `undefined` que
 * personne n'a testé. Ici elle se lit comme « rien à dire », qui est le bon défaut.
 */
export interface BlocDeRecherche {
  strategy: RegimeDeRecherche;
  /**
   * Les termes dont la SONDE SOLO rend 0 — pas « les termes relâchés », que Meilisearch ne rend
   * nulle part. Vide quand chaque terme existe séparément mais que leur intersection est vide :
   * désigner l'un d'eux serait inventer un coupable (ADR-0024).
   */
  terms_unmatched: string[];
  /** Écho de `meta.total` sous `widened`, `null` sous `all`. */
  widened_total: number | null;
}

/** TCK-2517 — une option d'une facette et son compte. */
export interface FacetteDeRecherche {
  readonly value: string | number;
  readonly count: number;
}

export interface SearchResult {
  data: import('./property').PropertyListItem[];
  meta: {
    current_page: number;
    last_page: number;
    per_page: number;
    total: number;
    /**
     * TCK-2517 — les comptes par option, rendus seulement pour les clés demandées par `facets=`
     * (`contract_type`, `type`, `bedrooms`, `neighborhood`). Chaque facette est calculée sous tous
     * les filtres SAUF le sien ; `bedrooms` est cumulé (l'option 3 compte « 3 et plus »).
     */
    facets?: Partial<Record<'contract_type' | 'type' | 'bedrooms' | 'neighborhood', FacetteDeRecherche[]>>;
    /**
     * TCK-3019 (ADR-0088 § 8) — le jeton de journal, rendu seulement quand la recherche est
     * journalisable (page 1, saisie ou critère). Opaque : le navigateur qui affiche la page le
     * déclare tel quel (`components/search/journal-de-recherche.ts`).
     */
    journal?: string;
  };
  search?: BlocDeRecherche;
  /**
   * TCK-1008 (P55.01) — l'heure UTC de la graine de rotation des emplacements (`2026-10-19T16`),
   * que les liens vers les pages suivantes renvoient. Optionnelle : une API antérieure ne la rend
   * pas.
   */
  seed_hour?: string;
}

/**
 * Ce que l'ÉCRAN a besoin de savoir du repli, une fois le bloc d'API normalisé.
 *
 * `null` = il n'y a rien à dire, et c'est le cas de l'écrasante majorité des requêtes.
 */
export type RepliDeRecherche = {
  /** Vide = « aucun bien ne réunit tous vos mots », non vide = ces termes-là ne matchent rien. */
  readonly termesSansResultat: readonly string[];
  /** Le nombre de biens réellement affichés sous le régime élargi. */
  readonly totalElargi: number;
};

/**
 * Normalise le bloc `search` en ce que l'écran doit dire — ou en `null`.
 *
 * Trois refus délibérés, et chacun évite une phrase fausse :
 *
 * 1. **`strategy !== 'widened'` ⇒ `null`**, même si `terms_unmatched` n'était pas vide. Sous le
 *    régime nominal les biens affichés portent TOUS les termes : il n'y a rien à relativiser, et
 *    afficher un avertissement au-dessus d'un résultat exact serait un mensonge de plus.
 * 2. **Les entrées non-chaînes ou vides sont écartées.** `apiFetch` ne valide rien : le type
 *    ci-dessus est une promesse, pas une garantie d'exécution, et une puce « Retirer «  » »
 *    serait irréparable pour l'utilisateur.
 * 3. **Le compte affiché sort du bloc, pas de `data.length`.** `data` est plafonné par
 *    `per_page` : compter les cartes rendrait « 30 biens proches » sur un repli qui en a 63.
 */
export function repliDeRecherche(result: SearchResult | null | undefined): RepliDeRecherche | null {
  const bloc = result?.search;
  if (!bloc || bloc.strategy !== 'widened') return null;

  const termes = Array.isArray(bloc.terms_unmatched)
    ? bloc.terms_unmatched.filter((t): t is string => typeof t === 'string' && t.trim() !== '')
    : [];

  // `widened_total` est l'écho de `meta.total` PAR CONSTRUCTION (ADR-0024) : le repli sur
  // `meta.total` ne choisit donc pas entre deux comptes, il lit le même par l'autre chemin.
  const totalElargi = typeof bloc.widened_total === 'number'
    ? bloc.widened_total
    : (result?.meta?.total ?? 0);

  return { termesSansResultat: termes, totalElargi };
}

/** Minuscule + accents pliés — même normalisation que `PropertySearchService::fold()`. */
function plier(valeur: string): string {
  return valeur.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}

/**
 * La requête privée d'UN terme — le geste « retirer le mot qui ne correspond à rien ».
 *
 * Découpe sur les mêmes frontières que le back (`/[^\p{L}\p{N}]+/u`, cf. `usefulTerms()`), pour
 * que « villa, Saly » compte bien deux termes et non un seul. La comparaison est faite sur la
 * forme PLIÉE : le back rend le terme tel que l'utilisateur l'a écrit, mais la sonde, elle, a
 * porté sur la forme normalisée — retirer « Saly » doit donc retirer « saly » et « SALY ».
 *
 * Rend une chaîne vide quand il ne reste plus rien : l'appelant écrit alors une URL sans `q`,
 * ce que `filtersToParams` fait déjà pour toute valeur vide.
 *
 * ⚠ La ponctuation d'origine n'est PAS conservée (« villa, Saly » → « villa ») : les séparateurs
 * ne sont pas des termes, et les recoller exactement demanderait de deviner lequel appartenait au
 * mot supprimé.
 */
export function retirerTermeDeLaRequete(requete: string, terme: string): string {
  const cible = plier(terme.trim());
  const mots = requete.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (cible === '') return mots.join(' ');
  return mots.filter((mot) => plier(mot) !== cible).join(' ');
}
