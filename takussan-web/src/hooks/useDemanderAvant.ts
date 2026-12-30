'use client';

import { useCallback, useState } from 'react';

import { useAvertissementDepart } from '@/hooks/useAvertissementDepart';

export interface DemandeDeSortie {
  readonly ouvert: boolean;
  readonly rester: () => void;
  readonly partir: () => void;
}

export interface DemanderAvant extends DemandeDeSortie {
  /** Fait le geste tout de suite si rien n'est modifié ; sinon, demande d'abord. */
  readonly demander: (geste: () => void) => void;
}

/**
 * ADR-0154 § 2 — « demander avant ce geste » : un geste qui jetterait une saisie modifiée (choisir un autre objet, Échap,
 * la croix…) attend la réponse de `DialogueDeSortie`. Fermer ou recharger la page prévient aussi, par la boîte du
 * navigateur. Les liens qui quittent la page : `useGardeDeSortie`, qui s'appuie sur celui-ci.
 *
 * Le geste retenu est celui du clic : il ne doit lire que ce qui ne change pas pendant que le dialogue est ouvert.
 */
export function useDemanderAvant(actif: boolean): DemanderAvant {
  const [enAttente, setEnAttente] = useState<(() => void) | null>(null);
  useAvertissementDepart(actif);

  const demander = useCallback(
    (geste: () => void) => {
      if (actif) setEnAttente(() => geste);
      else geste();
    },
    [actif],
  );

  return {
    demander,
    ouvert: enAttente !== null,
    rester: () => setEnAttente(null),
    partir: () => {
      setEnAttente(null);
      enAttente?.();
    },
  };
}
