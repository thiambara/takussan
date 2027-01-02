import type { DehydratedState } from '@tanstack/react-query';

/**
 * TCK-4105 (ADR-0178) — ce que la page a reçu du serveur et que le navigateur garde : la file des scripts en ligne, et les
 * lectures « en plus » qui attendent leur lecteur. À part de `lectures-du-serveur.tsx` : `AuthProvider`, monté sur tout le
 * site, n'en a besoin que pour l'oublier.
 */

/** La file que les scripts en ligne remplissent. */
export const FILE = '__lectures';

export interface Livraison {
  readonly attendues: DehydratedState | null;
  readonly enPlus: DehydratedState | null;
}

/** Par `queryHash`. ⚠ État de module : le navigateur seul l'écrit. */
export const enAttenteDeLeurLecteur = new Map<string, DehydratedState['queries'][number]>();

/**
 * À appeler partout où le cache TanStack s'oublie (changement d'espace ou de compte) : les clés ne portent ni l'un ni
 * l'autre, et une lecture gardée ici rentrerait dans le cache neuf, tenue pour fraîche.
 */
export function oublierLesLecturesRecues(): void {
  enAttenteDeLeurLecteur.clear();
  if (typeof window === 'undefined') return;
  const file = (window as unknown as Record<string, Livraison[] | undefined>)[FILE];
  // Vidée et non remplacée : les scripts encore en route passent par son `push`.
  if (file) file.length = 0;
}
