'use client';

import { useQueryClient } from '@tanstack/react-query';

import { useApiMutation, useApiQuery } from '@/hooks/useApiQuery';
import { cheminApi } from '@/lib/chemin-api';
import { maintenanceKeys } from '@/lib/queries/maintenance';
import type { ServiceProviderAgenciesResponse } from '@/lib/service-provider-onboarding';

export const agencesDuPrestataireKeys = {
  all: ['me', 'service-provider', 'agencies'] as const,
};

/** TCK-3975 — les agences avec lesquelles le prestataire connecté travaille, terminées comprises. */
export function useAgencesDuPrestataire() {
  return useApiQuery<ServiceProviderAgenciesResponse>(agencesDuPrestataireKeys.all, '/api/me/service-provider/agencies');
}

interface CollaborationTerminee {
  readonly data: { readonly id: number; readonly status: string | null; readonly ended_at: string | null };
}

/** TCK-3975 — le prestataire quitte une agence : elle lui retire ses interventions non terminées (TCK-592). */
export function useQuitterUneAgence(collaborationId: number) {
  const queryClient = useQueryClient();
  return useApiMutation<CollaborationTerminee>(
    {
      path: cheminApi`/api/me/service-provider/collaborations/${collaborationId}`,
      method: 'PATCH',
      body: () => ({ status: 'ended' }),
    },
    {
      invalidate: [agencesDuPrestataireKeys.all, maintenanceKeys.all],
      relireSurErreur: true,
      // La réponse d'abord : la ligne ne remontre pas « Quitter » le temps de la relecture.
      onSuccess: ({ data }) => {
        queryClient.setQueryData<ServiceProviderAgenciesResponse>(agencesDuPrestataireKeys.all, (lu) => lu && {
          ...lu,
          data: lu.data.map((l) => (l.collaboration_id === data.id ? { ...l, status: data.status, ended_at: data.ended_at } : l)),
        });
      },
    },
  );
}
