'use client';

import dynamic from 'next/dynamic';

import type { LibellesDuLabo } from './libelles';

/**
 * TCK-3094 — le LABO DE PALETTES, outil de préproduction : un composant flottant, déplaçable,
 * réductible, qui fait basculer la palette de marque du site entier (cinq marques relevées sur
 * Mobbin, la charte Lin, ou une palette personnelle).
 *
 * Monté par le layout racine, et SEULEMENT quand `outilsDePreproductionVisibles()` le permet (local,
 * préproduction) : en production, ni ce composant ni son morceau ne sont rendus ni téléchargés.
 *
 * Ce fichier est dans le graphe du layout racine : il ne porte que le marqueur et le chargement
 * différé du panneau (`PanneauDuLabo`), rendu dans le navigateur seul — il lit `localStorage` dès son
 * premier rendu. Garde du JS initial : `src/app/__tests__/js-initial-du-layout-racine.test.ts`.
 */
const PanneauDuLabo = dynamic(() => import('./PanneauDuLabo').then((m) => m.PanneauDuLabo), { ssr: false });

export function LaboDePalettes({ libelles }: { readonly libelles: LibellesDuLabo }) {
  return (
    <div data-testid="labo-de-palettes" data-outil-de-preproduction="">
      <PanneauDuLabo libelles={libelles} />
    </div>
  );
}
