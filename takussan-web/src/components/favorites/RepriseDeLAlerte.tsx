'use client';

import dynamic from 'next/dynamic';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';

import { useAuth } from '@/context/AuthContext';

import { reprendreLAlerte, type AlerteCommencee } from './alerte-commencee';

// Comme `SaveSearchButton` (TCK-1037) : le dialogue tire zod, il ne se charge que s'il y a une alerte à reprendre.
const SaveSearchDialog = dynamic(() => import('./SaveSearchDialog').then((m) => m.SaveSearchDialog));

/**
 * TCK-4083 (P383.01) — au retour de la connexion, rouvre l'alerte commencée, critères et nom compris.
 * Avant, la page revenait nue : depuis la barre de recherche, une sélection de favoris ou un bien retiré,
 * les critères n'étaient dans aucune adresse. Monté une fois, dans la coque publique ; ne rend rien sinon.
 */
export function RepriseDeLAlerte() {
  const { user, isLoading } = useAuth();
  const pathname = usePathname();
  const [reprise, setReprise] = useState<AlerteCommencee | null>(null);
  const [ouvert, setOuvert] = useState(false);
  const connecte = !isLoading && Boolean(user);

  useEffect(() => {
    if (!connecte) return;
    const garde = reprendreLAlerte(pathname);
    if (garde === null) return;
    // Lecture unique d'un système extérieur (l'onglet), après montage, comme `useIntentionDeReservation`.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setReprise(garde);
    setOuvert(true);
  }, [connecte, pathname]);

  if (reprise === null) return null;
  return (
    <SaveSearchDialog
      open={ouvert}
      onOpenChange={setOuvert}
      filters={{}}
      criteria={reprise.criteria}
      ouverture={1}
      alerteCochee={reprise.alerte}
      nomParDefaut={reprise.name}
    />
  );
}
