import type { Message } from '@/types/message';

/** Ce que l'ancre lit des pages chargées d'un fil (`MessagesPage` de `conversations.ts`). */
interface PagesDuFil {
  readonly pages: readonly { readonly data: readonly Message[]; readonly meta?: { readonly envoyes?: readonly number[] } }[];
}

/**
 * P252.01 (TCK-3104) — le plus grand identifiant rendu par une LECTURE du serveur, `null` sans aucun. La réponse
 * d'un envoi n'en est pas une : mon 102 peut arriver avant qu'on ait lu le 101 de l'autre. `mergeNewMessages`
 * tient la liste des envoyés pas encore relus.
 *
 * P252.04 (TCK-3106) — c'est aussi le dernier message AFFICHÉ, celui jusqu'où le fil est lu : tout ce qui le
 * précède est à l'écran, ce qui n'est pas vrai de mon 102.
 */
export function dernierLuAuServeur(fil: PagesDuFil | undefined): number | null {
  const envoyes = new Set(fil?.pages[0]?.meta?.envoyes);
  let max: number | null = null;
  for (const page of fil?.pages ?? []) {
    for (const { id } of page.data) if (!envoyes.has(id) && (max === null || id > max)) max = id;
  }
  return max;
}

/**
 * P252.01 (TCK-3104) — d'où repart le relevé des messages neufs (`after_id`). `null` : le fil est vide, il se relit
 * en entier. `1` (le plus petit que l'API accepte) : il était vide à la dernière lecture, et ne contient que mes
 * envois.
 */
export function ancreDuReleve(fil: PagesDuFil | undefined): number | null {
  return dernierLuAuServeur(fil) ?? (fil?.pages[0]?.meta?.envoyes?.length ? 1 : null);
}
