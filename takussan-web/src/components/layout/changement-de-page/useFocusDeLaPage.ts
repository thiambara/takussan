'use client';

import { useEffect, useRef, type MouseEvent, type RefObject } from 'react';

/** Posé par `RouteSkeleton` : la page n'est pas encore là. */
const SQUELETTE = '[data-squelette-de-page]';

export interface ChoixDUnePage {
  /** L'élément focalisé au moment du choix ; `null` : aucun choix en attente. */
  readonly attenteRef: RefObject<Element | null>;
  /**
   * À appeler au choix d'une page dans la colonne, la palette ou le tiroir ; l'événement du lien, quand il y en a un : un clic
   * qui ouvre un autre onglet du navigateur, ou la page déjà affichée, ne demande rien.
   */
  readonly choisir: (evenement?: MouseEvent<HTMLElement>) => void;
}

const ouvreAilleurs = (e: MouseEvent<HTMLElement>) => e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button > 0;

/** `true` : ce clic ne changera pas la page de cet onglet. */
function resteSurLaPage(evenement: MouseEvent<HTMLElement>): boolean {
  const lien = evenement.currentTarget;
  if (!(lien instanceof HTMLAnchorElement)) return false;
  return ouvreAilleurs(evenement) || (lien.target !== '' && lien.target !== '_self') || lien.pathname === window.location.pathname;
}

export function useChoixDUnePage(): ChoixDUnePage {
  const attenteRef = useRef<Element | null>(null);
  return {
    attenteRef,
    choisir: (evenement) => {
      if (evenement?.currentTarget && resteSurLaPage(evenement)) return;
      attenteRef.current = document.activeElement ?? document.body;
    },
  };
}

/**
 * TCK-3907 (P337.05, ADR-0156 § 2) — après un choix dans le menu, le focus va au `<main>` une fois la page rendue, sans
 * défilement. Next le laisse où il est : dans la colonne, à une douzaine de Tab de la page, ou sur `<body>`.
 *
 * Il ne se prend à personne : posé ailleurs entre-temps, par la page ou par la personne, il y reste.
 */
export function useFocusDeLaPage(chemin: string | null, contenu: string, { attenteRef }: ChoixDUnePage): void {
  const cheminVu = useRef(chemin);

  useEffect(() => {
    if (cheminVu.current === chemin) return;
    cheminVu.current = chemin;
    const depuis = attenteRef.current;
    attenteRef.current = null;
    const main = document.getElementById(contenu);
    if (!depuis || !main) return;

    const poser = () => {
      const actif = document.activeElement;
      const libre =
        actif === null ||
        actif === document.body ||
        actif === depuis ||
        // Le menu qui portait le choix s'est refermé et a rendu le focus à son bouton, hors de la page.
        (!depuis.isConnected && !main.contains(actif));
      if (libre) main.focus({ preventScroll: true });
    };
    if (!main.querySelector(SQUELETTE)) {
      poser();
      return;
    }
    const observateur = new MutationObserver(() => {
      if (main.querySelector(SQUELETTE)) return;
      observateur.disconnect();
      poser();
    });
    observateur.observe(main, { childList: true, subtree: true });
    return () => observateur.disconnect();
  }, [chemin, contenu, attenteRef]);

  // Un choix resté sans suite ne vaut pas pour le geste suivant : un onglet, un lien de la page.
  useEffect(() => {
    const oublier = () => {
      attenteRef.current = null;
    };
    window.addEventListener('pointerdown', oublier, true);
    window.addEventListener('popstate', oublier, true);
    return () => {
      window.removeEventListener('pointerdown', oublier, true);
      window.removeEventListener('popstate', oublier, true);
    };
  }, [attenteRef]);
}
