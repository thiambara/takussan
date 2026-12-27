/**
 * TCK-3948 (P322.08, ADR-0149) — la marque « une écriture a réussi depuis la dernière relecture ». Au retour, Next rend une
 * page de `/app` de sa mémoire, sans relire le serveur : la marque dit à la coque (`RelectureAuRetour`) qu'il faut la relire.
 *
 * Elle se pose à deux endroits :
 * - au succès de toute mutation, par le cache des mutations (`query-client.ts`) — rien à écrire dans l'écran ;
 * - par `marquerUneEcriture()`, après une écriture NUE d'un écran de `/app` : `apiRequest`, `appelBff` ou `fetch` attendus
 *   hors d'une mutation. `marque-d-ecriture.garde.test.ts` refuse celle qui ne le fait pas.
 *
 * Au niveau du module : une seule fenêtre, une seule mémoire de Next.
 */
let marque = false;

export function marquerUneEcriture(): void {
  marque = true;
}

/** Lit la marque et l'efface : la relecture qu'elle demande n'a lieu qu'une fois. */
export function prendreLaMarque(): boolean {
  const posee = marque;
  marque = false;
  return posee;
}
