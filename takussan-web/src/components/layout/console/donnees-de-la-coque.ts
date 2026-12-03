'use client';

import { useQueries, useQuery } from '@tanstack/react-query';

import { useAutorisation } from '@/components/admin/super/briques/Geste';
import { GESTE_SUPER_ADMIN, type EntreeDeConsole, type FamilleDeConsole } from '@/lib/navigation/inventaire-console';
import {
  aSuivreDuResume, // TCK-3042
  CLE_RESUME_DES_PAIEMENTS, // TCK-3042
  fetchResumeDesPaiements, // TCK-3042
  CLE_SANTE_DE_LA_PLATEFORME,
  CLE_TABLEAU_DU_RADAR,
  fetchTableauDuRadarDeLaCoque,
  fetchSanteDeLaCoque,
} from '@/lib/queries/super-admin-coque';
import { compteDeFile, optionsAccueilConsole, type AccueilConsole } from '@/lib/queries/accueil-console-cles'; // TCK-3089
import {
  QUEUE_REFETCH_INTERVAL_MS,
  QUEUE_STALE_TIME_MS,
  SUPER_ADMIN_QUEUES,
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

/**
 * Les entrées de la console qui portent un compte, et la requête de chacun. Une FILE (`SUPER_ADMIN_QUEUES`) ne porte
 * de compte que pour qui la DÉCIDE (aujourd'hui toutes au `super_admin`, comme « À traiter » d'« Aller à ») : le
 * support lit la modération sans compte (maquette `console-coque` c-1, « Modération en lecture »).
 */
function requeteDuCompte(entree: EntreeDeConsole, decide: boolean) {
  if (entree.compteur) {
    if (entree.compteur in SUPER_ADMIN_QUEUES && !decide) return null;
    return queueCountQueryOptions(entree.compteur);
  }
  // TCK-3042 — « Paiements » : le compte « À suivre » des 30 derniers jours, par la clé ENTIÈRE de la page (`select`).
  if (entree.id === 'paiements') {
    return {
      queryKey: CLE_RESUME_DES_PAIEMENTS as readonly unknown[],
      queryFn: fetchResumeDesPaiements as () => Promise<unknown>,
      select: (r: unknown) => aSuivreDuResume(r as Awaited<ReturnType<typeof fetchResumeDesPaiements>>),
      refetchInterval: QUEUE_REFETCH_INTERVAL_MS,
      staleTime: QUEUE_STALE_TIME_MS,
    };
  }
  // TCK-3089 (décision 6a) — « Demandes de droits » : le compte de la file `privacy_requests` de l'accueil (échéance
  // sous 7 jours ou dépassée, `PrivacyRequestsQueue`), du MÊME cache que l'accueil (`optionsAccueilConsole`). La file
  // n'est mesurée que pour le `super_admin` : sans lui, aucune requête.
  if (entree.id === 'droits') {
    if (!decide) return null;
    return {
      queryKey: optionsAccueilConsole.queryKey as readonly unknown[],
      queryFn: optionsAccueilConsole.queryFn as () => Promise<unknown>,
      select: (a: unknown) => compteDeFile(a as AccueilConsole, 'privacy_requests'),
      refetchInterval: optionsAccueilConsole.refetchInterval,
      staleTime: optionsAccueilConsole.staleTime,
    };
  }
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
  const decide = useAutorisation()(GESTE_SUPER_ADMIN);
  const entrees = familles.flatMap((f) => f.entrees).filter((e) => requeteDuCompte(e, decide) !== null);
  // Une requête par CLÉ : deux entrées qui lisent la même file n'en lancent qu'une.
  const parCle = new Map<string, NonNullable<ReturnType<typeof requeteDuCompte>>>();
  for (const e of entrees) {
    const r = requeteDuCompte(e, decide)!;
    parCle.set(JSON.stringify(r.queryKey), r);
  }
  const cles = [...parCle.keys()];
  const resultats = useQueries({ queries: [...parCle.values()] });
  const comptes = new Map<string, number>();
  for (const e of entrees) {
    const valeur = resultats[cles.indexOf(JSON.stringify(requeteDuCompte(e, decide)!.queryKey))]?.data;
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
