'use client';

import { useEffect, useState } from 'react';

interface Demande {
  readonly cible: () => HTMLElement | null;
  readonly depuis: Element | null;
}

/**
 * P306.04 — poser le focus après un geste sans dialogue (ligne retirée, tâche cochée) : la fonction rendue demande la
 * cible, cherchée une fois l'écran repeint. `attendre` la retient tant que les boutons sont désactivés par l'envoi.
 *
 * Le focus ne bouge que s'il est perdu, ou resté sur `depuis` : la personne a pu aller ailleurs pendant l'envoi.
 */
export function useFocusDemande(attendre = false) {
  const [demande, setDemande] = useState<Demande | null>(null);
  useEffect(() => {
    if (!demande || attendre) return;
    // React Query prévient ses lecteurs par `setTimeout(0)` : posé après, celui-ci voit la liste relue.
    const minuterie = window.setTimeout(() => {
      setDemande(null);
      const actif = document.activeElement;
      const cible = demande.cible();
      if (!cible) return;
      const perdu = actif === null || actif.contains(cible) || actif.matches(':disabled');
      if (perdu || actif === demande.depuis) cible.focus();
    }, 0);
    return () => window.clearTimeout(minuterie);
  }, [demande, attendre]);
  return (cible: () => HTMLElement | null, depuis: Element | null = null) => setDemande({ cible, depuis });
}
