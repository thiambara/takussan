'use client';

import { useEffect, useLayoutEffect, useRef } from 'react';

import { entreeCourante, memoriser, relire, urlCourante } from '@/lib/position-par-entree';

/** Au-delà, la hauteur ne reviendra pas : la liste a raccourci, ou la page est en erreur. */
const ATTENTE_DE_LA_HAUTEUR_MS = 5000;
const TOLERANCE_PX = 2;
const GESTES_QUI_REPRENNENT_LA_MAIN = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;

/**
 * Le dernier déplacement dans l'historique, pas encore servi. Au niveau du module, et non de la coque : revenir d'une page
 * publique remonte la coque, qui n'était pas là pour entendre l'événement.
 */
let retour: { readonly chemin: string } | null = null;
if (typeof window !== 'undefined') {
  window.addEventListener(
    'popstate',
    () => {
      retour = { chemin: window.location.pathname };
    },
    true, // En capture : React rend la page dans l'événement même, peut-être avant cet écouteur-ci.
  );
}

/**
 * Hors du crochet, et pas par goût : dans le corps d'un crochet, le React Compiler déplace la lecture d'une variable de
 * module après son effacement, et le retour était toujours perdu. Vitest n'applique pas le compilateur : seul `next build` le montre.
 */
function prendreLeRetour() {
  const demande = retour;
  retour = null;
  return demande;
}

/**
 * TCK-3909 (P337.03, ADR-0156 § 3) — au retour ou à l'avance, le `<main>` reprend la position qu'il avait pour cette entrée
 * d'historique. C'est lui qui défile au bureau, et le navigateur ne rend que la position du document. Un lien ne rend rien :
 * Next ramène la page en haut, ou à son ancre. Là où le document défile, le `<main>` reste à 0 et rien ne bouge.
 *
 * Seul un changement de CHEMIN rend une position : fermer une feuille, un filtre ou un onglet en arrière laisse la page en
 * place.
 */
export function usePositionDuContenu(chemin: string | null, contenu: string): void {
  /** Vrai du déplacement dans l'historique à la page rendue : le défilement est encore celui de la page quittée. */
  const suspendu = useRef(false);

  useEffect(() => {
    const main = document.getElementById(contenu);
    if (!main) return;
    const ranger = () => {
      if (!suspendu.current) memoriser(entreeCourante(), { y: main.scrollTop, url: urlCourante() });
    };
    const surRetour = () => {
      suspendu.current = window.location.pathname !== chemin;
    };
    main.addEventListener('scroll', ranger, { passive: true });
    window.addEventListener('popstate', surRetour, true);
    return () => {
      main.removeEventListener('scroll', ranger);
      window.removeEventListener('popstate', surRetour, true);
    };
  }, [chemin, contenu]);

  useLayoutEffect(() => {
    const demande = prendreLeRetour();
    suspendu.current = false;
    const main = document.getElementById(contenu);
    if (!main || demande === null || demande.chemin !== window.location.pathname) return;
    const rangee = relire(entreeCourante());
    if (rangee === null && window.location.hash !== '') return;
    const y = rangee !== null && rangee.url === urlCourante() ? rangee.y : 0;

    // La page quittée a laissé son défilement au `<main>`, qui est le même : on repart du haut en attendant la hauteur.
    if (main.scrollHeight - main.clientHeight < y || y === 0) main.scrollTop = 0;
    if (y === 0) return;

    suspendu.current = true;
    const rendre = () => {
      if (Math.abs(main.scrollTop - y) > TOLERANCE_PX && main.scrollHeight - main.clientHeight >= y - TOLERANCE_PX) main.scrollTop = y;
    };
    const arreter = () => {
      clearTimeout(echeance);
      mutations.disconnect();
      tailles.disconnect();
      GESTES_QUI_REPRENNENT_LA_MAIN.forEach((geste) => window.removeEventListener(geste, arreter, true));
      suspendu.current = false;
    };
    // La hauteur revient avec la lecture de la liste, et une relecture (ADR-0149) peut la reprendre un instant : la position
    // se rend à chaque fois, jusqu'à l'échéance ou au premier geste.
    const mutations = new MutationObserver(rendre);
    mutations.observe(main, { childList: true, subtree: true });
    const tailles = new ResizeObserver(rendre);
    for (const enfant of main.children) tailles.observe(enfant);
    const echeance = setTimeout(arreter, ATTENTE_DE_LA_HAUTEUR_MS);
    GESTES_QUI_REPRENNENT_LA_MAIN.forEach((geste) => window.addEventListener(geste, arreter, { capture: true, passive: true }));
    rendre();
    return arreter;
  }, [chemin, contenu]);
}
