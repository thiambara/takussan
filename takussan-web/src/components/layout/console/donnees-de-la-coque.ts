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
import { compteDeFile, optionsAccueilConsole, type AccueilConsole, type CleDeFile } from '@/lib/queries/accueil-console-cles'; // TCK-3089, TCK-3057
import { fetchAnnoncesEnDiffusion } from '@/lib/queries/annonces-en-diffusion'; // TCK-3055 — hors de super-admin.ts (TCK-1202)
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
  // TCK-3057 — « Référentiels » : la file `proposals` du même cache (TCK-3038 : « Reversements », `payouts_to_approve`).
  // Plusieurs entrées lisent alors la MÊME clé : la requête
  // ne porte plus de `select` (le dédoublonnage par clé n'en garderait qu'un), chaque entrée tire SON compte de
  // l'accueil entier ({@link COMPTE_DE_L_ACCUEIL}).
  if (entree.id in COMPTE_DE_L_ACCUEIL) {
    if (!decide) return null;
    return {
      queryKey: optionsAccueilConsole.queryKey as readonly unknown[],
      queryFn: optionsAccueilConsole.queryFn as () => Promise<unknown>,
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
      // TCK-3065 — sans `select` : la réponse ENTIÈRE, dont chaque entrée tire SON compte ({@link COMPTE_DU_RADAR}).
      refetchInterval: QUEUE_REFETCH_INTERVAL_MS,
      staleTime: QUEUE_STALE_TIME_MS,
    };
  }
  return null;
}

// TCK-3057 — l'entrée → sa file de l'accueil (`droits` : TCK-3089 ; `referentiels` : TCK-3057 ; `reversements` :
// TCK-3038, les reversements à approuver, même calcul que la ligne « À traiter » de l'accueil). « Paiements » n'y est
// pas : son compte « À suivre » vient du résumé de sa page (TCK-3042).
const COMPTE_DE_L_ACCUEIL: Readonly<Record<string, CleDeFile>> = {
  droits: 'privacy_requests',
  referentiels: 'proposals',
  reversements: 'payouts_to_approve',
};

// TCK-3065 — le compte de chaque entrée du Radar dans la même réponse : « Annonces » porte « À relire » (`extracted`),
// « Annonceurs » les relances dues. Une seule requête (même clé) ; un `select` par entrée l'aurait fait écraser.
const COMPTE_DU_RADAR: Readonly<Partial<Record<string, (r: Awaited<ReturnType<typeof fetchTableauDuRadarDeLaCoque>>) => number | undefined>>> = {
  annonceurs: (r) => r.data.follow_ups_due,
  'radar-annonces': (r) => r.data.stages?.extracted,
};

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
    const brute = resultats[cles.indexOf(JSON.stringify(requeteDuCompte(e, decide)!.queryKey))]?.data;
    // TCK-3065 — une entrée du Radar tire son compte de la réponse entière.
    const extraire = COMPTE_DU_RADAR[e.id];
    const file = COMPTE_DE_L_ACCUEIL[e.id]; // TCK-3057
    const valeur = file && brute ? compteDeFile(brute as AccueilConsole, file) : extraire && brute ? extraire(brute as Parameters<typeof extraire>[0]) : brute;
    if (typeof valeur === 'number') comptes.set(e.id, valeur);
  }
  return comptes;
}

// TCK-3061 — le point ambre d'« Annonceurs » : des réponses à lire (`replies_to_read`, TCK-3060). La même clé et la même
// réponse que le compte des relances dues (`select` à part) : aucun appel de plus, et aucun sans le geste du Radar.
export function useReponsesALireDuRadar(): number {
  const permis = useAutorisation()('platform.radar.operate');
  const { data } = useQuery({
    queryKey: CLE_TABLEAU_DU_RADAR as readonly unknown[],
    queryFn: fetchTableauDuRadarDeLaCoque as () => Promise<unknown>,
    select: (r: unknown) => (r as Awaited<ReturnType<typeof fetchTableauDuRadarDeLaCoque>>).data.replies_to_read ?? 0,
    enabled: permis,
    refetchInterval: QUEUE_REFETCH_INTERVAL_MS,
    staleTime: QUEUE_STALE_TIME_MS,
  });
  return permis ? (data ?? 0) : 0;
}

// TCK-3055 — le point « en diffusion » d'« Annonces » : combien d'annonces sont `live`. Sous `['super-admin',
// 'announcements']`, que « Arrêter », « Relancer » et toute publication invalident : arrêter la dernière retire le point.
// `super_admin` seul (la page l'est) : aucune requête sans le geste.
export const CLE_ANNONCES_EN_DIFFUSION = ['super-admin', 'announcements', 'en-diffusion'] as const;

export function useAnnoncesEnDiffusion(): number {
  const permis = useAutorisation()(GESTE_SUPER_ADMIN);
  const { data } = useQuery({
    queryKey: CLE_ANNONCES_EN_DIFFUSION,
    queryFn: fetchAnnoncesEnDiffusion,
    enabled: permis,
    refetchInterval: QUEUE_REFETCH_INTERVAL_MS,
    staleTime: QUEUE_STALE_TIME_MS,
  });
  return permis ? (data ?? 0) : 0;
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
