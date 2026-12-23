'use client';

import { createContext, useContext } from 'react';

/**
 * ADR-0142, amendement du 2026-12-03 — les titres que porte la barre du haut de la console au téléphone (le
 * libellé court de l'entrée, et son libellé long), fournis par la coque (`SuperAdminShell`).
 *
 * `PageDeConsole` les lit pour ne pas répéter, sous `md`, un titre que la barre porte déjà (les maquettes du
 * téléphone n'ont pas de titre de page sous la barre). Un titre que la barre ne porte pas — le nom d'une
 * agence, d'une personne, sur une page de détail — reste affiché : le masquer l'aurait perdu.
 * Hors de la coque (un test isolé), la liste est vide et rien n'est masqué.
 */
export const TitresDeLaBarreDeConsole = createContext<readonly string[]>([]);

export function useTitresDeLaBarreDeConsole(): readonly string[] {
  return useContext(TitresDeLaBarreDeConsole);
}
