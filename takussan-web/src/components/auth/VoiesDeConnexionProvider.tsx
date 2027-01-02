'use client';

import { createContext, use, type ReactNode } from 'react';

import type { VoiesDeConnexion } from '@/lib/voies-de-connexion';

const Voies = createContext<VoiesDeConnexion | null>(null);

/** TCK-4105 — les voies d'entrée lues par le serveur avec la page : la porte s'affiche d'emblée dans sa bonne forme. */
export function VoiesDeConnexionProvider({ voies, children }: { readonly voies: VoiesDeConnexion | null; readonly children: ReactNode }) {
  return <Voies.Provider value={voies}>{children}</Voies.Provider>;
}

/** `null` : le serveur ne les a pas lues, l'appelant demande. */
export function useVoiesDuServeur(): VoiesDeConnexion | null {
  return use(Voies);
}
