'use client';

import { useApiMutation, useApiQuery } from '@/hooks/useApiQuery';
import { cheminApi } from '@/lib/chemin-api';
import { maintenanceKeys } from '@/lib/queries/maintenance';

/** Un passage à venir, tel que `GET /api/agencies/{agence}/service-providers/{profil}/upcoming-visits` le rend. */
export interface PassageAVenir {
  readonly id: number;
  readonly title: string;
  readonly scheduled_at: string;
  readonly property_title: string | null;
}

interface PassagesAVenir {
  readonly data: readonly PassageAVenir[];
  /** Tous les passages, même au-delà de ceux que `data` liste. */
  readonly meta: { readonly total: number };
}

/** TCK-4052 — ce que l'agence lit avant de mettre un prestataire en pause. Sous `maintenance` : une réassignation la relit. */
export function usePassagesAVenir(agencyId: number, profilId: number) {
  return useApiQuery<PassagesAVenir>(
    [...maintenanceKeys.all, 'passages-a-venir', agencyId, profilId],
    cheminApi`/api/agencies/${agencyId}/service-providers/${profilId}/upcoming-visits`,
  );
}

/** TCK-592 — pause et reprise, par l'agence. Le carnet, et les listes où l'on choisit un prestataire, sont relus. */
export function useChangerLaCollaboration(agencyId: number) {
  return useApiMutation<{ readonly data: { readonly status: string | null } }, { readonly profilId: number; readonly status: 'active' | 'paused' }>(
    {
      path: ({ profilId }) => cheminApi`/api/agencies/${agencyId}/service-providers/${profilId}/collaboration`,
      method: 'PATCH',
      body: ({ status }) => ({ status }),
    },
    { relireSurErreur: true, invalidate: [['service-providers', agencyId], maintenanceKeys.all] },
  );
}
