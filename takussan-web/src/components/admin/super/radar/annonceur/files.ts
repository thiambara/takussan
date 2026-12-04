import { RADAR_ADVERTISER_QUEUES, type RadarAdvertiserQueue } from '@/types/radar';

/**
 * TCK-3061 (audit 12, décisions 1a, 3a) — l'ADRESSE des files d'annonceurs : `?queue=<file>&q=<recherche>&page=<n>`,
 * les mêmes valeurs que `filter[queue]`. La liste la lit et l'écrit ; la fiche (TCK-3062 : « ← <file> », « Annonceur
 * suivant ») la relit par {@link vueDesFiles} et y revient par {@link hrefDesFiles}. Une seule écriture de l'adresse.
 */
export const CHEMIN_DES_FILES = '/super-admin/radar/advertisers';

/** TCK-3062 — la taille d'une page de file : la liste et la place de la fiche (« Annonceur n sur N ») la partagent. */
export const PAR_PAGE_DES_FILES = 25;

/** La file de repli quand rien n'est lu : « À contacter » (la file d'avant « Réponses à lire »). */
export const FILE_DE_REPLI: RadarAdvertiserQueue = 'to_contact';

export function estFileDAnnonceurs(valeur: unknown): valeur is RadarAdvertiserQueue {
  return (RADAR_ADVERTISER_QUEUES as readonly unknown[]).includes(valeur);
}

/** Ce que l'adresse dit des files. Une file inconnue vaut une file absente : la page choisit alors la sienne. */
export interface VueDesFiles {
  readonly file: RadarAdvertiserQueue | null;
  readonly recherche: string;
  readonly page: number;
}

/** Lit `queue`, `q` et `page` d'une requête (`useSearchParams()`, ou la requête d'un lien). */
export function vueDesFiles(params: Pick<URLSearchParams, 'get'> | null | undefined): VueDesFiles {
  const file = params?.get('queue');
  const page = Number.parseInt(params?.get('page') ?? '', 10);
  return {
    file: estFileDAnnonceurs(file) ? file : null,
    recherche: params?.get('q')?.trim() ?? '',
    page: Number.isFinite(page) && page > 1 ? page : 1,
  };
}

/** La requête d'une vue (`?queue=follow_up&q=77&page=2`) ; la page 1 et une recherche vide ne s'écrivent pas. */
export function requeteDesFiles(vue: { readonly file: RadarAdvertiserQueue | null; readonly recherche?: string; readonly page?: number }): string {
  const params = new URLSearchParams();
  if (vue.file) params.set('queue', vue.file);
  if (vue.recherche) params.set('q', vue.recherche);
  if (vue.page && vue.page > 1) params.set('page', String(vue.page));
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

/** L'adresse des files sous une vue : le lien « ← <file> » de la fiche, l'onglet « Radar » du téléphone. */
export function hrefDesFiles(vue: Parameters<typeof requeteDesFiles>[0]): string {
  return `${CHEMIN_DES_FILES}${requeteDesFiles(vue)}`;
}

/**
 * La fiche d'un annonceur ouverte depuis une file : elle sait d'où l'on vient (`?queue=`). TCK-3062 — et sous quelle
 * recherche, à quelle page (`q`, `page`) : son « ← <file> » ramène à la même vue, « Annonceur n sur N › » y cherche sa place.
 */
export function hrefDeLaFiche(id: number, file: RadarAdvertiserQueue, vue: { readonly recherche?: string; readonly page?: number } = {}): string {
  return `${CHEMIN_DES_FILES}/${id}${requeteDesFiles({ file, recherche: vue.recherche, page: vue.page })}`;
}

/**
 * La file d'ouverture sans `queue` dans l'adresse (tranché à la rédaction de TCK-3061) : « Réponses à lire » s'il en
 * reste au moins une, sinon « À contacter ».
 */
export function fileDOuverture(comptes: Readonly<Partial<Record<RadarAdvertiserQueue, number>>> | null | undefined): RadarAdvertiserQueue {
  return (comptes?.replied ?? 0) > 0 ? 'replied' : FILE_DE_REPLI;
}
