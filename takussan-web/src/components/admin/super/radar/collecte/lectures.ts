'use client';

import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';

import type { ApiError } from '@/lib/api';
import {
  fetchRadarCrawlSources,
  fetchRadarCrawlSummary,
  fetchRadarDemand,
  fetchRadarTargetCount,
  radarKeys,
} from '@/lib/queries/radar';
import type { RadarCrawlSourcesResponse, RadarCrawlSummaryResponse, RadarDemandSettingResponse } from '@/types/radar';

/**
 * TCK-3067 — les lectures que la tête de Collecte partage avec ses trois onglets : une clé, une fonction, un cache.
 * Aucune ne garde le geste : la garde de page (serveur et coque) n'a monté Collecte qu'à l'opérateur qui porte
 * `platform.radar.operate` (comme `RadarConsole`, TCK-3065).
 */

/** Les sites collectés, avec leur rendement (`include=operator,yield`). */
export function useSourcesDeLaCollecte() {
  return useQuery<RadarCrawlSourcesResponse, ApiError>({
    queryKey: radarKeys.crawlSources(),
    queryFn: fetchRadarCrawlSources,
    staleTime: 10_000,
  });
}

/** La synthèse des 7 derniers jours (`GET crawl/summary?days=7`). */
export const JOURS_DE_LA_SYNTHESE = 7;

export function useSyntheseDeLaCollecte() {
  return useQuery<RadarCrawlSummaryResponse, ApiError>({
    queryKey: radarKeys.crawlSummary(JOURS_DE_LA_SYNTHESE),
    queryFn: () => fetchRadarCrawlSummary(JOURS_DE_LA_SYNTHESE),
    staleTime: 30_000,
  });
}

/**
 * La lecture du réglage de la demande, la même pour l'encart et pour la tête : un passage terminé depuis la lecture
 * précédente (`last_run_at` a changé) a pu changer les cibles, qui sont relues. Deux `queryFn` différentes sur
 * `radarKeys.demand()` perdraient cet effet selon l'observateur monté le premier.
 */
export function lireLaDemande(queryClient: QueryClient) {
  return async (): Promise<RadarDemandSettingResponse> => {
    const precedent = queryClient.getQueryData<RadarDemandSettingResponse>(radarKeys.demand());
    const suivant = await fetchRadarDemand();
    if (precedent && precedent.data.last_run_at !== suivant.data.last_run_at) {
      void queryClient.invalidateQueries({ queryKey: radarKeys.targets() });
    }
    return suivant;
  };
}

export function useReglageDeLaDemande() {
  const queryClient = useQueryClient();
  return useQuery<RadarDemandSettingResponse, ApiError>({
    queryKey: radarKeys.demand(),
    queryFn: lireLaDemande(queryClient),
    staleTime: 10_000,
  });
}

/** Combien de cibles (hors retirées), et combien d'actives : deux pages d'une ligne, `meta.total` seul. */
export function useComptesDesCibles() {
  const toutes = useQuery<number, ApiError>({
    queryKey: radarKeys.targetCount('all'),
    queryFn: () => fetchRadarTargetCount(),
    staleTime: 10_000,
  });
  const actives = useQuery<number, ApiError>({
    queryKey: radarKeys.targetCount('active'),
    queryFn: () => fetchRadarTargetCount('active'),
    staleTime: 10_000,
  });
  return { toutes, actives };
}
