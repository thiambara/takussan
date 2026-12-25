'use client';

import { useRef } from 'react';

import { cibleVoisine, controleDeLigne, placeDeLaLigne, type PlaceDansLaListe } from '@/lib/focus-de-ligne';

/** Le focus est-il déjà posé dans la page, hors de la surface qui se ferme et des gardes de base-ui ? */
function focusPoseAilleurs(): boolean {
  const actif = document.activeElement;
  return actif !== null && actif !== document.body && !actif.closest('[role="dialog"], [role="alertdialog"], [data-base-ui-focus-guard]');
}

/**
 * P306.02, P306.03 — où va le focus à la fermeture d'une surface ouverte depuis une ligne. base-ui le rend au bouton
 * d'ouverture, mais celui-ci a pu quitter la page avec sa ligne ; le focus tombait alors sur la page, et Tab repartait du haut.
 *
 * `retour` : ligne encore là, `declencheur` rend le focus au bouton d'origine (un dialogue annulé) ; `ligne`, au
 * contrôle de la ligne (une fiche).
 */
export function useFocusFinal(liste: string, retour: 'declencheur' | 'ligne') {
  const place = useRef<PlaceDansLaListe | null>(null);
  const partie = useRef(false);
  return {
    /** À l'ouverture : la voisine se retient avant toute écriture. */
    retenir: (id: number | string) => {
      place.current = placeDeLaLigne(liste, id);
      partie.current = false;
    },
    /** L'écriture a retiré la ligne. Ne pas s'en remettre à l'écran : la relecture peut ne pas y être encore peinte. */
    marquerPartie: () => {
      partie.current = true;
    },
    finalFocus: (): HTMLElement | boolean => {
      if (focusPoseAilleurs()) return false;
      if (!place.current) return true;
      const origine = partie.current ? null : controleDeLigne(liste, place.current.id);
      if (origine) return retour === 'ligne' ? origine : true;
      return cibleVoisine(place.current) ?? true;
    },
  };
}
