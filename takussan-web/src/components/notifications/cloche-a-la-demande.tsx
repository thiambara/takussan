'use client';

import dynamic from 'next/dynamic';

/** Le contenu de la cloche, chargé à son approche (TCK-4105) : listes, regroupements et gestes de notification. */
export const chargerLaCloche = () => import('./ContenuDeLaCloche').then((m) => m.ContenuDeLaCloche);
export const ContenuDeLaCloche = dynamic(chargerLaCloche);
