import type { QueryClient } from '@tanstack/react-query';

import { oublierLesLecturesRecues } from './lectures-recues';

/** La clé des profils de l'utilisateur, que le changement d'espace épargne (le menu garde sa coche). */
export const CLE_PROFILS = ['me', 'profiles'] as const;

/**
 * TCK-2482 (revue M3) — la clé de MUTATION du changement d'espace (`useSwitchActiveProfile`). Toute
 * surface qui propose une bascule lit `useIsMutating` sur elle : une bascule lancée ailleurs (le
 * sélecteur) se voit, au lieu d'en lancer une seconde concurrente. Ici et non dans `useProfiles`, que
 * vingt fichiers de test simulent sans connaître cet export.
 */
export const CLE_DE_BASCULE_D_ESPACE = ['me', 'profiles', 'bascule'] as const;

function estClePrefixee(cle: readonly unknown[], prefixe: readonly unknown[]): boolean {
  return prefixe.every((segment, i) => cle[i] === segment);
}

/**
 * TCK-2091 (P197.05), puis TCK-2229 (P197.06) — oublie et relit tout le cache hors les profils,
 * quand l'espace (profil actif) change. Depuis TCK-2050, toute lecture du navigateur porte le
 * profil actif ; une clé qui ne le porte pas (la plupart) garderait l'agence quittée jusqu'à son
 * `staleTime`. `reset` et non `invalidate`, pour ne jamais montrer l'ancien espace pendant la
 * relecture. Une liste de préfixes « portés par l'agence » serait l'oubli que ce point corrige.
 *
 * Quatre appelants, et eux seuls : l'`onSuccess` de `useSwitchActiveProfile` (changement par le
 * menu, confirmé par le serveur) et `AuthProvider`, quand la mise en page rend un profil que le
 * client ne tient pas encore (parcours d'accueil qui pose le cookie par une action serveur) ; `EspaceAccessible`,
 * quand le compte ne porte plus le profil tenu (TCK-3210), une fois la coque démontée ; et
 * `useRejoindreLEspace`, quand une invitation acceptée rend actif l'espace rejoint (P305.07, TCK-3597).
 */
export function oublierLeCacheDEspace(queryClient: QueryClient): Promise<void> {
  // Avant la remise à zéro, qui relit : ce que la page a reçu est de l'espace quitté (TCK-4105).
  oublierLesLecturesRecues();
  return queryClient.resetQueries({
    predicate: (query) => !estClePrefixee(query.queryKey, CLE_PROFILS),
  });
}
