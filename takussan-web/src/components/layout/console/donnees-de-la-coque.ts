'use client';

import { useQueries, useQuery } from '@tanstack/react-query';

import { useAutorisation } from '@/components/admin/super/briques/Geste';
import type { EntreeDeConsole, FamilleDeConsole } from '@/lib/navigation/inventaire-console';
import {
  CLE_SANTE_DE_LA_PLATEFORME,
  CLE_TABLEAU_DU_RADAR,
  fetchTableauDuRadarDeLaCoque,
  fetchSanteDeLaCoque,
} from '@/lib/queries/super-admin-coque';
import {
  QUEUE_REFETCH_INTERVAL_MS,
  QUEUE_STALE_TIME_MS,
  queueCountQueryOptions,
} from '@/lib/queries/super-admin-queues';

/**
 * TCK-3036 — ce que la coque de la console LIT, et rien d'autre : les comptes des files (colonne, rail, onglets,
 * Menu, « À traiter ») et le point de santé. Pastilles rafraîchies à 60 s ; les écrans de décision invalident les
 * mêmes clés (`super-admin-queues.ts`), le compte suit donc la décision sans attendre le tour suivant.
 *
 * ⚠ AUCUNE requête sans son geste : un compte n'est demandé que pour une entrée que l'opérateur voit (la coque ne
 * passe que les familles de `consolePour`, déjà filtrées), et la santé que s'il porte `platform.health.view`.
 */

/** Les entrées dont la pastille ne vient pas d'une file de `super-admin-queues.ts` : les relances Radar dues. */
const ENTREES_DU_RADAR: ReadonlySet<string> = new Set(['annonceurs', 'radar-annonces']);

/** Les entrées de la console qui portent un compte, et la requête de chacun. */
function requeteDuCompte(entree: EntreeDeConsole) {
  if (entree.compteur) return queueCountQueryOptions(entree.compteur);
  if (ENTREES_DU_RADAR.has(entree.id)) {
    // La clé et la réponse ENTIÈRE de `NavigationDuRadar` (un seul appel quand les deux sont montés) ; la coque n'en
    // garde que les relances dues (`select`).
    return {
      queryKey: CLE_TABLEAU_DU_RADAR as readonly unknown[],
      queryFn: fetchTableauDuRadarDeLaCoque as () => Promise<unknown>,
      select: (r: unknown) => (r as Awaited<ReturnType<typeof fetchTableauDuRadarDeLaCoque>>).data.follow_ups_due,
      refetchInterval: QUEUE_REFETCH_INTERVAL_MS,
      staleTime: QUEUE_STALE_TIME_MS,
    };
  }
  return null;
}

/**
 * Les comptes des entrées visibles, par `id` d'entrée (absent : pas de compte, ou pas encore lu). Une requête par
 * file, dédoublonnée par sa clé : « Annonces » et « Annonceurs » du Radar lisent la même.
 */
export function useComptesDeLaConsole(familles: readonly FamilleDeConsole[]): ReadonlyMap<string, number> {
  const entrees = familles.flatMap((f) => f.entrees).filter((e) => requeteDuCompte(e) !== null);
  // Une requête par CLÉ : deux entrées qui lisent la même file n'en lancent qu'une.
  const parCle = new Map<string, NonNullable<ReturnType<typeof requeteDuCompte>>>();
  for (const e of entrees) {
    const r = requeteDuCompte(e)!;
    parCle.set(JSON.stringify(r.queryKey), r);
  }
  const cles = [...parCle.keys()];
  const resultats = useQueries({ queries: [...parCle.values()] });
  const comptes = new Map<string, number>();
  for (const e of entrees) {
    const valeur = resultats[cles.indexOf(JSON.stringify(requeteDuCompte(e)!.queryKey))]?.data;
    if (typeof valeur === 'number') comptes.set(e.id, valeur);
  }
  return comptes;
}

export type EtatDeSante = 'ok' | 'degradee';

/**
 * Le point de santé : `degradee` dès que l'état global n'est pas `ok` (`degraded` ou `failed`) ; `null` tant que
 * rien n'est lu, ou sans le geste (aucune requête alors).
 */
export function useSanteDeLaCoque(): EtatDeSante | null {
  const peut = useAutorisation();
  const permis = peut('platform.health.view');
  const { data } = useQuery({
    queryKey: CLE_SANTE_DE_LA_PLATEFORME,
    queryFn: fetchSanteDeLaCoque,
    enabled: permis,
    refetchInterval: 60_000,
    staleTime: 30_000,
  });
  if (!permis || !data) return null;
  return data.data.status === undefined || data.data.status === 'ok' ? 'ok' : 'degradee';
}
