'use client';

import { useApiQuery } from '@/hooks/useApiQuery';
import type { PaginatedResponse } from '@/types/api';
import type { Lease } from '@/types/lease';

/**
 * TCK-1042 (P70.07) — séparé de `leases.ts`, qui le réexporte : la modale de bienvenue du
 * locataire est montée par la coque de `/app`, et importer `leases.ts` y faisait entrer ses
 * 42 exports, que le bundler n'élague pas (mesuré sur le JS de `/app/overview`).
 */
export type ActiveLeaseSummary = Pick<Lease, 'id' | 'reference_number'> & {
  /** TCK-3766 — le locataire occupait déjà les lieux à la signature : pas de fenêtre de bienvenue. */
  readonly tenant_already_housed?: boolean | null;
};

/**
 * TCK-968 (P48.01) — les baux actifs du compte, pour la modale de bienvenue et la check-list
 * d'entrée du locataire. Par l'API Laravel : un `fetch` relatif vers `/api/leases` visait le serveur
 * Next, qui n'a pas ce relais, et les deux ne s'affichaient jamais. Une seule clé pour les deux
 * lecteurs de l'accueil, donc une seule requête.
 *
 * TCK-1804 (P162.07) — `active` seul, et c'est voulu : un bail en préavis (`terminating`) est encore
 * en cours, mais la bienvenue et la check-list d'ENTRÉE n'ont pas de sens pour un locataire qui
 * s'apprête à partir. Ne pas le remplacer par la liste des baux en cours.
 */
export function useActiveLeaseSummaries(enabled = true) {
  return useApiQuery<PaginatedResponse<ActiveLeaseSummary>>(
    ['leases', 'active-summaries'],
    '/api/leases',
    {
      params: {
        // Les trois dates servent à l'API pour `tenant_already_housed` (TCK-3766).
        fields: { leases: ['id', 'reference_number', 'start_date', 'signed_at', 'rent_settled_until'] },
        filter: { status: 'active' },
        per_page: 50,
      },
      enabled,
    },
  );
}
