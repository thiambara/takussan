'use client';

import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

/** Le temps laissé à Next pour dire le titre le premier : son annonce part d'un effet, donc un rendu plus tard. */
const DELAI_DE_L_ANNONCE_MS = 150;

/**
 * La région de Next (`app-router-announcer.js`) : une balise `next-route-announcer`, dont la racine d'ombre porte le texte.
 * Détail interne, relu à chaque montée de version (`annonceur-de-next.test.tsx`). Absente : la coque parle seule.
 */
export function annonceurDeNext(): Node | null {
  return document.getElementsByTagName('next-route-announcer')[0]?.shadowRoot?.childNodes[0] ?? null;
}

const balisesDeTitre = () => new Set(document.head.querySelectorAll('title'));

/**
 * TCK-3907 (P337.02, ADR-0156 § 1) — dit le titre de la page neuve, une fois. Next lit le titre au changement de page et n'y
 * revient pas : arrivé après le squelette, il n'était jamais dit.
 *
 * Le titre neuf se reconnaît à sa BALISE, pas à son texte : Next en monte une par page, et deux fiches peuvent porter le même
 * titre. Tant que la balise est celle de la page quittée, ou absente, rien ne se dit.
 */
export function useAnnonceDeLaPage(chemin: string | null): RefObject<HTMLDivElement | null> {
  const region = useRef<HTMLDivElement>(null);
  /** Les balises de la page affichée (celle de Next, et le nom que pose une fiche), relevées avant le rendu qui les remplace. */
  const connues = useRef<ReadonlySet<Element>>(new Set());
  const cheminDit = useRef(chemin);

  // En mise en page, et non après : l'observateur ci-dessous a déjà vu la balise neuve quand un effet ordinaire passe.
  useLayoutEffect(() => {
    if (cheminDit.current === chemin) return;
    cheminDit.current = chemin;
    const boite = region.current;
    if (!boite) return;
    boite.textContent = '';

    const quittees = connues.current;
    let ditParNext: string | null = null;
    let attente: ReturnType<typeof setTimeout> | undefined;
    const annoncer = () => {
      observateur.disconnect();
      const titre = document.title.trim();
      if (titre !== '' && titre !== ditParNext) boite.textContent = titre;
    };
    const suivre = () => {
      const balise = document.head.querySelector('title');
      if (attente !== undefined || balise === null || quittees.has(balise) || !balise.textContent?.trim()) return;
      attente = setTimeout(annoncer, DELAI_DE_L_ANNONCE_MS);
    };
    const observateur = new MutationObserver((mutations) => {
      const next = annonceurDeNext();
      if (next && mutations.some((m) => next.contains(m.target))) ditParNext = next.textContent?.trim() ?? null;
      suivre();
    });
    observateur.observe(document.head, { childList: true, subtree: true, characterData: true });
    const next = annonceurDeNext();
    if (next) observateur.observe(next, { childList: true, subtree: true, characterData: true });
    suivre();
    return () => {
      clearTimeout(attente);
      observateur.disconnect();
    };
  }, [chemin]);

  useEffect(() => {
    const relever = () => {
      connues.current = balisesDeTitre();
    };
    relever();
    const observateur = new MutationObserver(relever);
    observateur.observe(document.head, { childList: true });
    return () => observateur.disconnect();
  }, []);

  return region;
}
