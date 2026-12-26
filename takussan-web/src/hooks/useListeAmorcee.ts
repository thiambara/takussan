'use client';

import { useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useEffect, useEffectEvent } from 'react';

import type { ApiError } from '@/lib/api';

interface ListeAmorcee<T> {
  readonly queryKey: QueryKey;
  readonly queryFn: () => Promise<T>;
  readonly enabled: boolean;
  /** La page lue par le serveur. */
  readonly initialData: T;
  /** L'heure de cette lecture (`lectureHorodatee`). Absente : lue à l'instant, et le cache l'emporte. */
  readonly lueA?: number;
}

/**
 * ADR-0150 § 4 — une liste amorcée par le serveur montre la lecture LA PLUS RÉCENTE, celle de la page ou celle du navigateur.
 *
 * `initialDataUpdatedAt` seul ne suffit pas : React Query n'emploie `initialData` que sur un cache VIDE. Il donne son âge à la
 * page (rejouée par le routeur, elle se relit) ; l'effet, lui, pose une page plus récente que le cache d'une visite d'avant.
 * Une lecture déjà périmée se relit d'elle-même : on n'y touche pas, elle repasserait pour fraîche.
 */
export function useListeAmorcee<T>({ queryKey, queryFn, enabled, initialData, lueA }: ListeAmorcee<T>) {
  const client = useQueryClient();
  const liste = useQuery<T, ApiError>({ queryKey, queryFn, enabled, initialData: () => initialData, initialDataUpdatedAt: lueA });
  const poser = useEffectEvent((heure: number) => {
    const etat = client.getQueryState(queryKey);
    if (etat && !etat.isInvalidated && etat.dataUpdatedAt < heure) client.setQueryData<T>(queryKey, initialData, { updatedAt: heure });
  });
  useEffect(() => {
    if (lueA !== undefined) poser(lueA);
  }, [lueA]);
  return liste;
}
