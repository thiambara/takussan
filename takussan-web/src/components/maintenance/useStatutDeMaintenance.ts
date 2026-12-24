'use client';

import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { ApiError } from '@/lib/api';
import { appelBff } from '@/lib/bff';
import type { MaintenanceStatusResponse } from '@/types/super-admin';

export const CLE_DU_STATUT = ['maintenance-status'] as const;

async function fetchStatus(): Promise<MaintenanceStatusResponse | null> {
  try {
    return await appelBff<MaintenanceStatusResponse>('/api/maintenance/status');
  } catch (erreur) {
    // TCK-1221 (P79.06) — une réponse en échec (le 502 `{ code }` du relais quand l'API ne répond
    // pas) n'est pas un statut : elle est ignorée, sans lever, et le bandeau ne s'affiche pas.
    if (erreur instanceof ApiError) return null;
    throw erreur;
  }
}

/**
 * Le statut que lisent le bandeau et l'avis qui recouvre la page : une clé, donc une requête. `null` : le relais a
 * échoué, on ne sait rien.
 *
 * `networkMode: 'always'` — TCK-3460 : `AvisDeMaintenance` suspend les lectures de la page par `onlineManager` ; celle-ci,
 * qui dit quand la maintenance finit, doit continuer.
 */
export function useStatutDeMaintenance(refetchInterval: number): UseQueryResult<MaintenanceStatusResponse | null> {
  return useQuery({ queryKey: CLE_DU_STATUT, queryFn: fetchStatus, refetchInterval, networkMode: 'always' });
}
