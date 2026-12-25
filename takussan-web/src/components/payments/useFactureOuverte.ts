'use client';

import { useSearchParams } from 'next/navigation';
import { useState } from 'react';

/**
 * TCK-3740 (P320.01) — la facture dont la fiche est ouverte : celle qu'on vient de choisir, sinon celle
 * que désigne l'adresse (`?invoice=12`, la cible `invoice` d'une notification). Fermer la fiche retire le
 * paramètre, sans relire le serveur : recharger la page ne la rouvre pas.
 */
export function useFactureOuverte() {
  // `useSearchParams` rend `null` hors du routeur (tests de composant).
  const params = useSearchParams() as ReturnType<typeof useSearchParams> | null;
  const [choisie, ouvrir] = useState<number | null>(null);
  const demandee = params?.get('invoice') ?? null;
  const deLAdresse = demandee !== null && /^[1-9]\d*$/.test(demandee) ? Number(demandee) : null;

  const fermer = () => {
    ouvrir(null);
    if (demandee === null) return;
    const suite = new URLSearchParams(params?.toString());
    suite.delete('invoice');
    const qs = suite.toString();
    window.history.replaceState(null, '', qs ? `${window.location.pathname}?${qs}` : window.location.pathname);
  };

  return { factureOuverte: choisie ?? deLAdresse, ouvrir, fermer };
}
