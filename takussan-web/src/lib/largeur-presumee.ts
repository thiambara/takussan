'use client';

import { createContext } from 'react';

/** TCK-4105 (ADR-0178) — la largeur d'écran que le serveur suppose, en `rem` ; `null` : il n'en suppose aucune. */
export const LargeurPresumee = createContext<number | null>(null);

const BORNE = /^\((width >= |width < |min-width: ?)(\d+(?:\.\d+)?)rem\)$/;

/**
 * La réponse du serveur à une requête de média. Il ne sait juger que la largeur : hauteur, pointeur ou requête
 * composée rendent `false`, comme sans supposition. Une supposition fausse se corrige au montage, comme avant.
 */
export function reponseDuServeur(requete: string, largeur: number | null): boolean {
  const lue = largeur === null ? null : BORNE.exec(requete);
  if (!lue || largeur === null) return false;
  return lue[1] === 'width < ' ? largeur < Number(lue[2]) : largeur >= Number(lue[2]);
}
