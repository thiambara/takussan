import type { GesteDeConsole } from '@/lib/navigation/inventaire-console';
import type { AgencyModerationAction } from '@/lib/queries/super-admin';

/**
 * TCK-600 (ADR-0048 §6) — les transitions qu'une agence peut prendre depuis la console : une agence
 * suspendue n'a qu'une sortie, `reinstate`. TCK-3083 — la fiche seule les porte : la liste n'a plus
 * de carte ni de geste de modération (décision 1a).
 *
 * TCK-3080 — la vérification n'a qu'une porte, la décision KYC (audit 09, décision 1a) : `verify` et
 * `unverify` ne sont plus proposés (routes retirées de l'API). Retirer la vérification hors échéance
 * passe par « Suspendre », avec motif.
 *
 * TCK-3738 (P318.06) — une agence fermée, encore vérifiée, se rouvre ; non vérifiée, elle repasse par la décision KYC.
 */
export function transitionsDeModeration(agency: {
  status: string | null;
  is_verified: boolean;
}): AgencyModerationAction[] {
  const status = agency.status ?? 'inactive';
  if (status === 'suspended') return ['reinstate'];
  if (status === 'inactive' && agency.is_verified) return ['reopen', 'suspend'];
  return ['suspend'];
}

/** Les gestes qui exigent un motif (API : `SuspendAgencyRequest`, `ReinstateAgencyRequest`, `ReopenAgencyRequest`). */
export const AVEC_MOTIF: ReadonlySet<AgencyModerationAction> = new Set(['suspend', 'reinstate', 'reopen']);

/**
 * Le geste plateforme que chaque transition exige ; la sentinelle `GESTE_SUPER_ADMIN` = `super_admin` seul
 * (TCK-3037 : jugée par `useAutorisation`, jamais une absence).
 */
export const GESTE_DE_TRANSITION: Readonly<Record<AgencyModerationAction, GesteDeConsole>> = {
  suspend: 'platform.agencies.suspend',
  reinstate: 'platform.agencies.suspend',
  reopen: 'super_admin',
};
