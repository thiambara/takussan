import { RADAR_LISTING_STAGES, RADAR_SOURCE_SITES, type RadarListingStage, type RadarSourceSite } from '@/types/radar';

/**
 * TCK-3065 (audit 12, chantier C, décisions 4a et 6a) — l'ADRESSE de la liste des annonces du Radar :
 * `?stage=<étape>|source_gone|all&q=…&site=…&target=…&run=…&page=…`.
 *
 * La liste la lit et l'écrit ; la fiche d'une annonce (TCK-3066, « Retour ») la relit par {@link vueDepuisLaFiche} et
 * y revient par {@link hrefDesAnnonces} ; le lien « Nouvelles : 6 › » d'un passage de la collecte (TCK-3067) l'écrit par
 * {@link hrefDesAnnonces}`({ filtre: 'all', passage })`. Une seule écriture de l'adresse.
 *
 * Sans `stage`, la file ouvre sur « À relire » (`extracted`), la plus ancienne en tête : l'ordre de « suivante »
 * (`useGestesFiche`). « Toutes les étapes » garde la plus récente d'abord ; les sources disparues, la disparition la
 * plus récente d'abord (l'ordre par défaut de l'API, TCK-3064).
 */
export const CHEMIN_DES_ANNONCES = '/super-admin/radar';

/** La file des sources disparues de biens encore publiés (`filter[source_gone]=1`). */
export const SOURCES_DISPARUES = 'source_gone' as const;
/** Toutes les étapes, sans `filter[stage]`. */
export const TOUTES_LES_ETAPES = 'all' as const;

export type FiltreDesAnnonces = RadarListingStage | typeof SOURCES_DISPARUES | typeof TOUTES_LES_ETAPES;

/** La file d'ouverture (décision 4a). */
export const FILTRE_PAR_DEFAUT: FiltreDesAnnonces = 'extracted';

export function estFiltreDesAnnonces(valeur: unknown): valeur is FiltreDesAnnonces {
  return valeur === SOURCES_DISPARUES || valeur === TOUTES_LES_ETAPES || (RADAR_LISTING_STAGES as readonly unknown[]).includes(valeur);
}

const estSite = (valeur: unknown): valeur is RadarSourceSite => (RADAR_SOURCE_SITES as readonly unknown[]).includes(valeur);

/** Un identifiant de l'adresse : un entier ≥ 1, ou rien (l'API rend 400 sur une valeur non entière). */
function identifiant(valeur: string | null | undefined): number | null {
  return valeur && /^[1-9]\d*$/.test(valeur) ? Number(valeur) : null;
}

/** Ce que l'adresse dit de la liste. Une valeur inconnue vaut une valeur absente. */
export interface VueDesAnnonces {
  readonly filtre: FiltreDesAnnonces;
  readonly recherche: string;
  readonly site: RadarSourceSite | null;
  readonly cible: number | null;
  /** `filter[discovered_by_run_id]` : les annonces neuves d'un passage de la collecte. */
  readonly passage: number | null;
  readonly page: number;
}

export const VUE_PAR_DEFAUT: VueDesAnnonces = { filtre: FILTRE_PAR_DEFAUT, recherche: '', site: null, cible: null, passage: null, page: 1 };

/** Lit l'adresse (`useSearchParams()`, ou la requête d'un lien). */
export function vueDesAnnonces(params: Pick<URLSearchParams, 'get'> | null | undefined): VueDesAnnonces {
  const stage = params?.get('stage');
  const site = params?.get('site');
  return {
    filtre: estFiltreDesAnnonces(stage) ? stage : FILTRE_PAR_DEFAUT,
    recherche: params?.get('q')?.trim() ?? '',
    site: estSite(site) ? site : null,
    cible: identifiant(params?.get('target')),
    passage: identifiant(params?.get('run')),
    page: identifiant(params?.get('page')) ?? 1,
  };
}

/** La requête d'une vue (`?stage=extraction_failed&page=2`) ; les valeurs par défaut ne s'écrivent pas. */
export function requeteDesAnnonces(vue: Partial<VueDesAnnonces>): string {
  const params = new URLSearchParams();
  if (vue.filtre && vue.filtre !== FILTRE_PAR_DEFAUT) params.set('stage', vue.filtre);
  if (vue.recherche) params.set('q', vue.recherche);
  if (vue.site) params.set('site', vue.site);
  if (vue.cible) params.set('target', String(vue.cible));
  if (vue.passage) params.set('run', String(vue.passage));
  if (vue.page && vue.page > 1) params.set('page', String(vue.page));
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

/** L'adresse de la liste sous une vue. */
export function hrefDesAnnonces(vue: Partial<VueDesAnnonces> = {}): string {
  return `${CHEMIN_DES_ANNONCES}${requeteDesAnnonces(vue)}`;
}

/** La vue est-elle celle d'ouverture ? (« Réinitialiser » n'a alors rien à faire.) */
export function estVueParDefaut(vue: VueDesAnnonces): boolean {
  return requeteDesAnnonces(vue) === '';
}

/**
 * La fiche d'une annonce ouverte depuis la liste : elle porte la vue d'où l'on vient (`?from=<requête encodée>`), pour
 * le « Retour » de TCK-3066. La vue d'ouverture ne s'écrit pas : le retour sans `from` y mène déjà.
 */
export function hrefDeLaFicheAnnonce(id: number, vue: Partial<VueDesAnnonces> = {}): string {
  const qs = requeteDesAnnonces(vue);
  return `${CHEMIN_DES_ANNONCES}/${id}${qs ? `?from=${encodeURIComponent(qs.slice(1))}` : ''}`;
}

/** La vue d'où vient une fiche (`?from=`), relue et bornée comme l'adresse de la liste. */
export function vueDepuisLaFiche(params: Pick<URLSearchParams, 'get'> | null | undefined): VueDesAnnonces {
  return vueDesAnnonces(new URLSearchParams(params?.get('from') ?? ''));
}

/** Le tri d'une vue : la file la plus ancienne d'abord, « Toutes » et les sources disparues la plus récente d'abord. */
export function triDeLaVue(filtre: FiltreDesAnnonces): 'created_at' | '-created_at' | '-source_gone_at' {
  if (filtre === SOURCES_DISPARUES) return '-source_gone_at';
  return filtre === TOUTES_LES_ETAPES ? '-created_at' : 'created_at';
}
