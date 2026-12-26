import type { QueryClient, QueryKey } from '@tanstack/react-query';

/** Ce qu'une écriture a supprimé, et les lectures gardées d'où l'ôter. */
export interface LigneRetiree<TLigne> {
  /** Le début de clé des lectures visées : jamais une famille où un autre objet porte les mêmes identifiants. */
  readonly cle: QueryKey;
  /** Le chemin de la liste sous `data`, vide quand `data` est la liste : `['room_photos', 'photos']`. */
  readonly dans?: readonly string[];
  readonly estElle: (ligne: TLigne) => boolean;
}

type Objet = Readonly<Record<string, unknown>>;
const estObjet = (v: unknown): v is Objet => typeof v === 'object' && v !== null && !Array.isArray(v);

function oter(valeur: unknown, chemin: readonly string[], estElle: (ligne: never) => boolean): unknown {
  const [cle, ...suite] = chemin;
  if (Array.isArray(valeur)) {
    if (cle !== undefined) return valeur.map((v) => oter(v, chemin, estElle));
    const reste = valeur.filter((ligne) => !estElle(ligne as never));
    return reste.length === valeur.length ? valeur : reste;
  }
  if (cle === undefined || !estObjet(valeur) || !(cle in valeur)) return valeur;
  return { ...valeur, [cle]: oter(valeur[cle], suite, estElle) };
}

const longueur = (reponse: unknown): number => (estObjet(reponse) && Array.isArray(reponse.data) ? reponse.data.length : 0);

/** Les pages d'une même lecture : le total de chacune suit la liste, sinon « 12 biens » en montrerait 11. */
function oterDesPages(pages: readonly unknown[], chemin: readonly string[], estElle: (ligne: never) => boolean): unknown[] {
  const suivantes = pages.map((page) => (estObjet(page) && 'data' in page ? { ...page, data: oter(page.data, chemin, estElle) } : page));
  const otees = chemin.length > 0 ? 0 : pages.reduce<number>((n, page, i) => n + longueur(page) - longueur(suivantes[i]), 0);
  if (otees === 0) return suivantes;
  return suivantes.map((page) => {
    if (!estObjet(page) || !estObjet(page.meta) || typeof page.meta.total !== 'number') return page;
    return { ...page, meta: { ...page.meta, total: Math.max(0, page.meta.total - otees) } };
  });
}

/**
 * ADR-0155 § 2 (TCK-3916) — une ligne supprimée quitte les lectures gardées dès la réponse de l'API, sans attendre leur
 * relecture : l'écran qui se ferme ou qui se rouvre ne la montre plus. Une liste (`{ data }`) ou un défilement
 * (`{ pages: [{ data }] }`) ; toute autre forme reste telle quelle.
 */
export function retirerDuCache<TLigne>(client: QueryClient, { cle, dans = [], estElle }: LigneRetiree<TLigne>): void {
  const elle = estElle as (ligne: never) => boolean;
  client.setQueriesData({ queryKey: cle }, (avant: unknown) => {
    if (!estObjet(avant)) return avant;
    if (Array.isArray(avant.pages)) return { ...avant, pages: oterDesPages(avant.pages, dans, elle) };
    return oterDesPages([avant], dans, elle)[0];
  });
}
