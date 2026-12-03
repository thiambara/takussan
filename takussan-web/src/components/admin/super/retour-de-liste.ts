/**
 * TCK-1742 / TCK-1744 (P168.04) — le lien de retour d'un détail de la console rend la requête de la
 * liste quittée. La liste la passe au détail dans `?liste=` ; le détail ne la recopie qu'après
 * l'avoir réduite à ses clés connues et à leurs valeurs bornées, pour qu'un `?liste=` écrit à la
 * main ne mène qu'à une vue de la liste, jamais ailleurs.
 */

import { TRIS_DES_AGENCES } from '@/lib/queries/super-admin';

/**
 * Une borne : la liste des valeurs admises, ou (TCK-3083) un prédicat pour une valeur libre mais bornée — une
 * recherche, une date, une page —, que l'énumération ne peut pas dire.
 */
export type BorneDeListe = readonly string[] | ((valeur: string) => boolean);
export type BornesDeListe = Readonly<Record<string, BorneDeListe>>;

// TCK-3083 — les bornes des valeurs libres de la liste des agences.
const RECHERCHE = (v: string) => v.length > 0 && v.length <= 100;
const DATE = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);
const PAGE = (v: string) => /^[1-9]\d{0,4}$/.test(v);

/**
 * Les filtres de `/super-admin/agencies` que porte l'URL. TCK-3083 — la liste entière y vit (jetons, recherche,
 * dates, tri, page) : le retour du détail la rend telle qu'elle a été quittée.
 */
export const FILTRES_LISTE_AGENCES: BornesDeListe = {
  status: ['active', 'inactive', 'suspended'],
  is_verified: ['1', '0'],
  kyc: ['to_review', 'expiring', 'missing'],
  upgrade: ['pending'],
  trial_ending: ['7'],
  q: RECHERCHE,
  created_from: DATE,
  created_to: DATE,
  sort: TRIS_DES_AGENCES,
  page: PAGE,
};

function admise(borne: BorneDeListe, valeur: string): boolean {
  return typeof borne === 'function' ? borne(valeur) : borne.includes(valeur);
}

/** Les filtres de `/super-admin/agency-upgrade-requests` que porte l'URL. */
export const FILTRES_LISTE_DEMANDES_DE_PASSAGE: BornesDeListe = {
  // TCK-3086 — `decided` : l'onglet « Décidées » (les trois issues) ; sans statut, « À décider ».
  status: ['pending', 'decided', 'approved', 'rejected', 'revoked'],
};

/** La requête réduite aux clés et valeurs de `bornes`, sans `?` (vide s'il n'en reste rien). */
export function requeteBornee(brut: string | null | undefined, bornes: BornesDeListe): string {
  const source = new URLSearchParams(brut ?? '');
  const sortie = new URLSearchParams();
  for (const [cle, borne] of Object.entries(bornes)) {
    const v = source.get(cle);
    if (v !== null && admise(borne, v)) sortie.set(cle, v);
  }
  return sortie.toString();
}

/** Le lien d'une ligne vers son détail, qui porte la requête de la liste. */
export function versLeDetail(href: string, requeteListe: string): string {
  return requeteListe ? `${href}?liste=${encodeURIComponent(requeteListe)}` : href;
}

/** Le lien de retour du détail : la liste, avec la requête qu'il a reçue, bornée. */
export function retourALaListe(liste: string, brut: string | null, bornes: BornesDeListe): string {
  const qs = requeteBornee(brut, bornes);
  return qs ? `${liste}?${qs}` : liste;
}
