import type { PaginatedResponse } from '@/types/api';

/**
 * TCK-3062 (audit 12, chantier B) — la place d'un annonceur dans la file d'où l'on vient, lue par la liste elle-même
 * (`GET advertisers?filter[queue]=…&fields[radar_advertisers]=id`, même tri, même recherche, même taille de page) :
 * aucune route « suivant » côté API (tranché à la rédaction, tant que les files restent sous quelques centaines).
 *
 * La recherche part de la page que l'adresse porte (`?page=`), puis avance, puis recule — {@link PAGES_LUES_MAX} pages
 * au plus. Absent de la file (son issue vient d'être posée), l'annonceur n'a plus de place : « suivant » est alors le
 * premier de la page qu'il occupait.
 */
export const PAGES_LUES_MAX = 8;

export interface PlaceDansLaFile {
  /** La place (1 = le premier), `null` quand l'annonceur n'est plus dans la file. */
  readonly position: number | null;
  /** Le `total` de la file. */
  readonly total: number;
  /** L'annonceur suivant et la page où il se trouve ; `null` en fin de file. */
  readonly suivant: { readonly id: number; readonly page: number } | null;
}

type LirePage = (page: number) => Promise<PaginatedResponse<{ readonly id: number }>>;

export async function placeDansLaFile(id: number, pageDepart: number, lire: LirePage): Promise<PlaceDansLaFile> {
  const depart = Math.max(1, pageDepart);
  const premiere = await lire(depart);
  const { total, last_page: derniere, per_page: parPage } = premiere.meta;
  const lues = new Map([[depart, premiere.data]]);

  const ordre = [depart];
  for (let p = depart + 1; p <= derniere; p += 1) ordre.push(p);
  for (let p = depart - 1; p >= 1; p -= 1) ordre.push(p);

  for (const page of ordre.slice(0, PAGES_LUES_MAX)) {
    const lignes = lues.get(page) ?? (await lire(page)).data;
    lues.set(page, lignes);
    const i = lignes.findIndex((l) => l.id === id);
    if (i < 0) continue;
    const position = (page - 1) * parPage + i + 1;
    if (i + 1 < lignes.length) return { position, total, suivant: { id: lignes[i + 1].id, page } };
    if (page < derniere) {
      const apres = lues.get(page + 1) ?? (await lire(page + 1)).data;
      return { position, total, suivant: apres.length > 0 ? { id: apres[0].id, page: page + 1 } : null };
    }
    return { position, total, suivant: null };
  }

  const tete = premiere.data.find((l) => l.id !== id);
  return { position: null, total, suivant: tete ? { id: tete.id, page: depart } : null };
}
