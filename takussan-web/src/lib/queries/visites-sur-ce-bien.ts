'use client';

import { useAuth } from '@/context/AuthContext';
import { useApiQuery } from '@/hooks/useApiQuery';
import { cheminApi } from '@/lib/chemin-api';
import type { ApiResponse } from '@/types/api';
import type { VisitWindow } from '@/types/visit';

/** Une visite du compte qui compte encore dans la limite : à confirmer ou confirmée, pas encore passée. */
export interface VisiteSurCeBien {
  readonly id: number;
  readonly status: 'scheduled' | 'confirmed';
  readonly scheduled_at: string | null;
  readonly preferred_window: VisitWindow | null;
}

/** `GET /api/public/properties/{slug}/my-visits` : la règle même du refus `visit.active_limit_reached`. */
export interface VisitesSurCeBien {
  readonly max: number;
  readonly visits: readonly VisiteSurCeBien[];
}

/**
 * TCK-3959 (P339.06) — les visites du compte connecté sur ce bien, relues à chaque ouverture de la boîte.
 * Rend `null` sous la limite, sans compte, en cours de lecture et en échec : le formulaire reste alors, et
 * l'API garde la limite.
 */
export function useLimiteDeVisites(slug: string, ouverte: boolean): VisitesSurCeBien | null {
  const { user } = useAuth();
  const { data } = useApiQuery<ApiResponse<VisitesSurCeBien>>(
    ['visits', 'sur-ce-bien', slug, user?.id ?? null],
    cheminApi`/api/public/properties/${slug}/my-visits`,
    { enabled: ouverte && Boolean(user), staleTime: 0 },
  );
  const lues = user ? data?.data : undefined;
  return lues && lues.visits.length >= lues.max ? lues : null;
}
