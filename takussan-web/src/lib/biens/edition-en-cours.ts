'use client';

import { useEffect, useRef, useSyncExternalStore } from 'react';

/** Ce que l'édition d'un bien offre aux gestes posés hors d'elle, tant que son formulaire est modifié. */
export interface EditionDuBien {
  /** Enregistre la correction sans quitter la page ; `false` : refusée, rien ne doit la suivre. */
  readonly enregistrer: () => Promise<boolean>;
  /** Met la section « Édition », et ses erreurs, sous les yeux. */
  readonly montrer: () => void;
}

/**
 * TCK-3801 (P331.05, ADR-0154 § 3) — les éditions modifiées, par bien. Un registre de module et non un contexte de la
 * page : au téléphone, le menu du bien est monté par la coque (feuille « ⋯ »), hors de l'arbre de la page, comme pour
 * `gestes-en-vol.ts`.
 */
const editions = new Map<number, EditionDuBien>();
const abonnes = new Set<() => void>();
const prevenir = () => abonnes.forEach((abonne) => abonne());
const abonner = (abonne: () => void) => {
  abonnes.add(abonne);
  return () => {
    abonnes.delete(abonne);
  };
};

/** L'édition modifiée de ce bien, ou `null` : rien à enregistrer. */
export function useEditionModifiee(propertyId: number): EditionDuBien | null {
  return useSyncExternalStore(
    abonner,
    () => editions.get(propertyId) ?? null,
    () => null,
  );
}

/** Déclare l'édition de ce bien tant que `modifiee` est vrai. */
export function useDeclarerLEdition(propertyId: number, modifiee: boolean, gestes: EditionDuBien): void {
  const courants = useRef(gestes);
  useEffect(() => {
    courants.current = gestes;
  });
  useEffect(() => {
    if (!modifiee) return;
    const edition: EditionDuBien = {
      enregistrer: () => courants.current.enregistrer(),
      montrer: () => courants.current.montrer(),
    };
    editions.set(propertyId, edition);
    prevenir();
    return () => {
      if (editions.get(propertyId) === edition) editions.delete(propertyId);
      prevenir();
    };
  }, [propertyId, modifiee]);
}
