'use client';

import { useQuery } from '@tanstack/react-query';

import { useAuth } from '@/context/AuthContext';
import { appelBff } from '@/lib/bff';
import type { FeatureFlagsMeResponse } from '@/types/super-admin';

/**
 * Un drapeau du compte, `false` tant qu'il n'est pas lu. TCK-4105 — lu par qui s'en sert : un fournisseur à la racine
 * faisait partir cette requête à chaque page de chaque compte, pour aucun lecteur.
 *
 * `/api/feature-flags/me` est authentifié (`auth:sanctum`) : rien ne part pour un visiteur anonyme.
 */
export function useFeatureFlag(key: string): boolean {
  const { user } = useAuth();
  const { data } = useQuery({
    queryKey: ['feature-flags', 'me'],
    queryFn: () => appelBff<FeatureFlagsMeResponse>('/api/feature-flags/me'),
    staleTime: 60_000,
    enabled: Boolean(user),
  });
  return data?.data?.[key] ?? false;
}
