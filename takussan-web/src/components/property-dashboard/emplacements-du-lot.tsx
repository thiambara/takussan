'use client';

import { createContext, use, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * TCK-3851 — où la sélection de `PropertyList` se pose dans la barre d'outils de `PropertyListFilters`, qui
 * l'enveloppe : la barre du lot prend la place de la barre d'outils, et « tout sélectionner » (Annonces, bureau)
 * reste à sa gauche dans les deux états. La sélection vit toujours dans la liste.
 */
export interface EmplacementsDuLot {
  readonly barre: HTMLElement | null;
  readonly toutSelectionner: HTMLElement | null;
}

const Contexte = createContext<EmplacementsDuLot | null>(null);

export const EmplacementsDuLotProvider = Contexte.Provider;

/** Rend `children` dans l'emplacement ; sans barre d'outils au-dessus de la liste, là où il est écrit. */
export function DansLaBarre({ place, children }: { readonly place: keyof EmplacementsDuLot; readonly children: ReactNode }) {
  const emplacements = use(Contexte);
  if (!emplacements) return children;
  const cible = emplacements[place];
  return cible ? createPortal(children, cible) : null;
}
