'use client';

import { useEffect, useRef } from 'react';

import { destinationDuClic } from '@/components/shared/IndicateurDeNavigation';
import { useDemanderAvant, type DemanderAvant } from '@/hooks/useDemanderAvant';

/**
 * TCK-2670, commune depuis TCK-3809 (ADR-0154) — la garde de sortie d'une page modifiable, tant qu'une modification n'est
 * pas enregistrée. `useDemanderAvant`, plus les LIENS :
 *
 * - **un lien qui quitte la page** (barre latérale, flèche de retour du téléphone, lien de la
 *   vérification…) est retenu AVANT tout autre écouteur — capture sur `window`, donc avant le routeur
 *   de Next et l'indicateur de navigation — et `DialogueDeSortie` demande « Rester » ou « Abandonner les
 *   modifications ». Abandonner remet la saisie à l'enregistré (`abandonner`), puis rejoue le clic ;
 * - **un lien de section** (`?section=…` sur la même page) passe : le formulaire reste monté, rien ne se perd ;
 * - **recharger, fermer l'onglet, un lien externe** : la boîte du navigateur (`beforeunload`).
 *
 * Limites, écrites au ticket : le bouton « Précédent » du navigateur et le geste de retour ne
 * s'annulent pas (`popstate`) — dans la fiche de l'agence, ils ramènent au sommaire sans rien perdre, puisque
 * le formulaire reste monté et la barre visible ; hors de la fiche, ils partent. La palette de
 * commandes navigue par le routeur, sans lien : elle n'est pas retenue.
 */
export function useGardeDeSortie(actif: boolean, abandonner: () => void): DemanderAvant {
  const garde = useDemanderAvant(actif);
  const { demander } = garde;
  const laisserPasser = useRef(false);

  useEffect(() => {
    if (!actif) return;
    function retenir(evenement: MouseEvent) {
      if (laisserPasser.current) return;
      const courante = new URL(window.location.href);
      const visee = destinationDuClic(evenement, courante);
      if (visee === null) return;
      // Un lien de section : même page, `?section=` — il ne quitte rien.
      if (visee.pathname === courante.pathname && visee.searchParams.has('section')) return;
      const lien = (evenement.target as Element).closest('a[href]');
      if (!(lien instanceof HTMLAnchorElement)) return;
      evenement.preventDefault();
      evenement.stopPropagation();
      demander(() => {
        laisserPasser.current = true;
        try {
          lien.click();
        } finally {
          laisserPasser.current = false;
        }
      });
    }
    window.addEventListener('click', retenir, { capture: true });
    return () => window.removeEventListener('click', retenir, { capture: true });
  }, [actif, demander]);

  return {
    ...garde,
    partir: () => {
      abandonner();
      garde.partir();
    },
  };
}
