'use client';

import { useApiMutation } from '@/hooks/useApiQuery';
import { cheminApi } from '@/lib/chemin-api';
import type { DemandeOuverte } from '@/types/demande-ouverte';

/**
 * TCK-3540 (P300.07) — clore UNE demande ouverte d'un bien, par sa propre route et avec son avis : annuler une visite.
 * L'identifiant se passe à l'appel : l'agent en choisit plusieurs, closes l'une après l'autre.
 */
export function useCloreUneDemande() {
  return useApiMutation<unknown, DemandeOuverte>(
    { path: (d) => cheminApi`/api/property-visits/${d.id}/cancel`, method: 'POST', body: () => undefined },
    { relireSurErreur: true, invalidate: [['visits', 'list'], ['leases', 'defaults']] },
  );
}
