'use client';

import { useEffect, useEffectEvent } from 'react';

/**
 * TCK-3683 (P319.04) — la page est rendue par le cache d'historique (`pageshow`, `persisted`), telle qu'on l'a quittée :
 * `auRetour` défait ce que le départ avait posé (bouton en attente, secret saisi, somme à relire).
 *
 * Tout départ par `window.location` qui laisse une attente derrière lui l'emploie ; la garde est dans son test.
 */
export function useRetourDuCache(auRetour: () => void): void {
  const surRetour = useEffectEvent(auRetour);

  useEffect(() => {
    const surPageMontree = (evenement: PageTransitionEvent) => {
      if (evenement.persisted) surRetour();
    };
    window.addEventListener('pageshow', surPageMontree);
    return () => window.removeEventListener('pageshow', surPageMontree);
  }, []);
}
