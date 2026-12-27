'use client';

import { useId, useState, type KeyboardEvent, type RefObject } from 'react';

/**
 * TCK-3036 — LE MOTEUR des palettes, sorti de `PaletteDeCommandes` (TCK-2482) pour que « Aller à » de la console
 * (`PaletteDeConsole`) le partage sans hériter de ses sources (`useMenuDeLEspace` de `/app`) : motif ARIA
 * combobox/listbox écrit à la main, le champ garde le focus, les flèches, Début et Fin déplacent
 * `aria-activedescendant`, Entrée choisit. Échap et le voile restent à Base UI (`Dialog`), le retour du focus à
 * {@link focusFinalDeLaPalette}.
 *
 * Revue M1 de TCK-2482 — l'option active est retenue par sa CLÉ, pas par son rang : une option qui arrive (ou
 * disparaît) palette ouverte décale les rangs, jamais la cible d'Entrée. Une clé disparue rend la main à la première.
 */
export function useListeDeLaPalette<O extends { readonly cle: string }>(
  resultats: readonly O[],
  choisir: (option: O | undefined) => void,
) {
  const idListe = useId();
  const [cleActive, setCleActive] = useState<string | null>(null);
  const indexActif = resultats.length === 0 ? -1 : Math.max(0, resultats.findIndex((o) => o.cle === cleActive));
  const idOption = (index: number) => `${idListe}-option-${index}`;

  const activer = (index: number) => {
    setCleActive(resultats[index]?.cle ?? null);
    document.getElementById(idOption(index))?.scrollIntoView?.({ block: 'nearest' });
  };
  const deplacer = (pas: 1 | -1) => {
    if (resultats.length === 0) return;
    activer((indexActif + pas + resultats.length) % resultats.length);
  };

  const surTouche = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      deplacer(1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      deplacer(-1);
    } else if ((event.key === 'Home' || event.key === 'End') && resultats.length > 0) {
      // Début / Fin : la première ou la dernière option (le curseur du champ se déplace aux flèches gauche et droite).
      event.preventDefault();
      activer(event.key === 'Home' ? 0 : resultats.length - 1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      choisir(resultats[indexActif]);
    }
  };

  /** Les attributs du champ combobox (le libellé et le reste restent à l'appelant). */
  const proprietesDuChamp = {
    role: 'combobox' as const,
    'aria-expanded': resultats.length > 0,
    'aria-controls': resultats.length > 0 ? idListe : undefined,
    'aria-autocomplete': 'list' as const,
    'aria-activedescendant': indexActif >= 0 ? idOption(indexActif) : undefined,
    onKeyDown: surTouche,
  };

  return { idListe, idOption, indexActif, setCleActive, proprietesDuChamp };
}

/**
 * Le `finalFocus` d'une palette (revue I5 de TCK-2482) : fermée par un CHOIX, rien n'est forcé (la page choisie prend
 * le focus une fois rendue, par la coque : `useFocusDeLaPage`) ; sinon le focus revient à l'élément d'avant s'il est encore dans le DOM, au défaut de Base UI sinon.
 * `fermeeParUnChoix` est consommé : la fermeture suivante (Échap) rend de nouveau le focus.
 */
export function focusFinalDeLaPalette(
  fermeeParUnChoix: RefObject<boolean>,
  retourDuFocus: RefObject<HTMLElement | null> | undefined,
): HTMLElement | boolean {
  if (fermeeParUnChoix.current) {
    fermeeParUnChoix.current = false;
    return false;
  }
  const element = retourDuFocus?.current ?? null;
  return element !== null && element.isConnected ? element : true;
}
