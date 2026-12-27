'use client';

import { useEffect, type RefObject } from 'react';

/**
 * TCK-2836, TCK-3141 — la barre fixée au bas de l'écran publie sa hauteur MESURÉE dans `--barre-d-action-hauteur`,
 * sur `<html>` : le `<main>` la réserve (ADR-0134 § 2), le toast et le dock flottant se posent au-dessus. Son contenu
 * la fait varier (une ligne d'alerte, deux boutons empilés, le bilan d'un lot). Avant la mesure, et une fois la barre
 * démontée, ce sont les valeurs écrites de `globals.css` qui valent.
 *
 * @param actif  la barre est dans l'emplacement de la coque : ailleurs, elle n'est pas le bas de l'écran.
 */
export function usePublierLaHauteurDeLaBarre(ref: RefObject<HTMLElement | null>, actif: boolean): void {
  useEffect(() => {
    const barre = ref.current;
    if (!barre || !actif) return;
    const racine = document.documentElement;
    const publier = () => racine.style.setProperty('--barre-d-action-hauteur', `${barre.getBoundingClientRect().height}px`);
    publier();
    const observateur = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(publier);
    // La boîte ENTIÈRE : la zone sûre s'ajoute au rembourrage, que la boîte de contenu (le défaut) ne voit pas.
    observateur?.observe(barre, { box: 'border-box' });
    return () => {
      observateur?.disconnect();
      racine.style.removeProperty('--barre-d-action-hauteur');
    };
  }, [ref, actif]);
}
