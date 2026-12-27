'use client';

import { useApiMutation, useApiQuery } from '@/hooks/useApiQuery';
import { cheminApi } from '@/lib/chemin-api';
import type { DemandeOuverte, DemandesOuvertesDuBien } from '@/types/demande-ouverte';

/** TCK-3542 (P300.08) — ce qui reste ouvert sur un bien, lu à l'ouverture du dialogue qui change son statut. */
export function useDemandesOuvertesDuBien(propertyId: number) {
  return useApiQuery<{ data: DemandesOuvertesDuBien }>(['properties', 'open-requests', propertyId], cheminApi`/api/properties/${propertyId}/open-requests`, {
    staleTime: 0,
  });
}

/**
 * TCK-4091 (P391.04) — pourquoi l'agent clôt ces demandes : le cas de `BookingRejectionReason`, et ses mots, que la
 * feuille de décision aurait demandés un par un.
 */
export interface MotifDeCloture {
  readonly code: 'property_allocated' | 'property_sold' | 'property_unavailable';
  readonly texte: string;
}

/**
 * TCK-3540, TCK-3542 (P300.07, P300.08) — clore UNE demande ouverte d'un bien, par sa propre route et avec son avis :
 * annuler une visite, refuser ou annuler une candidature ou une offre. L'identifiant se passe à l'appel : l'agent en
 * choisit plusieurs, closes l'une après l'autre.
 */
export function useCloreUneDemande() {
  return useApiMutation<unknown, { readonly demande: DemandeOuverte; readonly motif: MotifDeCloture }>(
    {
      path: ({ demande: d }) => {
        if (d.type === 'visite') return cheminApi`/api/property-visits/${d.id}/cancel`;
        return d.gesture === 'reject' ? cheminApi`/api/bookings/${d.id}/reject` : cheminApi`/api/bookings/${d.id}/cancel`;
      },
      method: 'POST',
      body: ({ demande: d, motif }) =>
        d.type === 'reservation' && d.gesture === 'reject' ? { reason_code: motif.code, reason: motif.texte } : { reason: motif.texte },
    },
    { relireSurErreur: true, invalidate: [['visits', 'list'], ['leases', 'defaults'], ['bookings'], ['customer-timeline'], ['properties', 'open-requests']] },
  );
}
