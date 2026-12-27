'use client';

import { useLayoutEffect, useRef, type RefObject } from 'react';

/**
 * TCK-4079 (P379.03) — après « Voir N biens de plus », le focus va au premier bien AJOUTÉ. Sans cela il restait sous la
 * suite, à une trentaine de Tab en arrière du premier bien neuf, et retombait sur la page entière quand le bouton
 * disparaissait avec la dernière page.
 *
 * Il ne se prend à personne : posé ailleurs entre-temps, il y reste. Sans défilement : le premier bien neuf arrive là où
 * était le bouton.
 *
 * @param grille l'élément dont chaque enfant est un bien
 * @param nombre le nombre de biens rendus
 */
export function useFocusSurLaSuite(grille: RefObject<HTMLElement | null>, nombre: number, voirPlus: () => void): () => void {
  const demandeA = useRef<number | null>(null);

  useLayoutEffect(() => {
    const rang = demandeA.current;
    if (rang === null || nombre === rang) return;
    demandeA.current = null;
    // Moins de biens : un filtre a remplacé la liste, la suite demandée n'existe plus.
    if (nombre < rang) return;
    const actif = document.activeElement;
    if (actif !== null && actif !== document.body && actif.closest('[data-voir-plus]') === null) return;
    // Une fiche rend la ligne du téléphone ET la carte du bureau, l'une masquée : le focus va à celle qui se voit.
    const liens = [...(grille.current?.children[rang]?.querySelectorAll<HTMLElement>('a[href]') ?? [])];
    (liens.find((lien) => lien.getClientRects().length > 0) ?? liens[0])?.focus({ preventScroll: true });
  }, [nombre, grille]);

  return () => {
    demandeA.current = nombre;
    voirPlus();
  };
}
