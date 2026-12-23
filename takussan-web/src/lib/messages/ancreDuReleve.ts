import type { Message } from '@/types/message';

/** Ce que l'ancre lit des pages chargées d'un fil (`MessagesPage` de `conversations.ts`). */
interface PagesDuFil {
  readonly pages: readonly { readonly data: readonly Message[]; readonly meta?: { readonly envoyes?: readonly number[] } }[];
}

/**
 * P252.01 (TCK-3104) — d'où repart le relevé des messages neufs (`after_id`) : le plus grand identifiant rendu par
 * une LECTURE du serveur. La réponse d'un envoi n'en est pas une : mon 102 peut arriver avant qu'on ait lu le 101
 * de l'autre, et repartir de 102 le sauterait. `mergeNewMessages` tient la liste des envoyés pas encore relus.
 *
 * `null` : le fil est vide, il se relit en entier. `1` (le plus petit que l'API accepte) : il était vide à la
 * dernière lecture, et ne contient que mes envois.
 */
export function ancreDuReleve(fil: PagesDuFil | undefined): number | null {
  const envoyes = new Set(fil?.pages[0]?.meta?.envoyes);
  let max: number | null = null;
  for (const page of fil?.pages ?? []) {
    for (const { id } of page.data) if (!envoyes.has(id) && (max === null || id > max)) max = id;
  }
  return max ?? (envoyes.size > 0 ? 1 : null);
}
