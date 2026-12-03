import { ApiError, apiRequest } from './api';
import { codeDoubleFacteur, type CodeDoubleFacteur } from './double-facteur';

/**
 * TCK-600 (ADR-0047) — les gestes de la console plateforme, recopie des VALEURS de
 * `App\Models\Enums\PlatformAbility` (parité gardée par `platform-abilities.parity.test.ts`).
 *
 * Seules les valeurs sont recopiées, JAMAIS la matrice niveau → gestes : le front lit les gestes
 * de l'opérateur courant dans `GET /api/admin/me/abilities`, et filtre avec.
 */
export const PLATFORM_ABILITIES = [
  'platform.console.access',
  'platform.reports.view',
  'platform.health.view',
  'platform.agencies.view',
  'platform.users.view',
  'platform.users.support',
  'platform.users.block',
  'platform.moderation.view',
  'platform.search.global',
  'platform.radar.operate',
  'platform.users.impersonate',
  'platform.users.erase',
  'platform.operators.manage',
  'platform.agencies.suspend',
  'platform.kyc.view',
  'platform.settings.manage',
  'platform.radar.publish',
  'platform.ai.view',
  'platform.ai.manage',
] as const;

export type PlatformAbility = (typeof PLATFORM_ABILITIES)[number];

/** Les niveaux d'opérateur, du plus bas au plus haut — valeurs de `App\Models\Enums\PlatformProfileLevel` (parité gardée). */
export const PLATFORM_LEVELS = ['viewer', 'support', 'super_admin'] as const;

export type PlatformLevel = (typeof PLATFORM_LEVELS)[number];

export type PlatformAbilities = {
  level: PlatformLevel | null;
  abilities: PlatformAbility[];
  /**
   * TCK-3037 (ADR-0142 § 2) — le plus bas niveau qui porte chaque geste, dérivé par l'API de la matrice
   * (`PlatformAbility::minimumLevel()`) : l'état « Réservé » nomme le niveau requis sans la recopier. Facultatif
   * pour les doublures de test ; absent, « Réservé » nomme le `super_admin`.
   */
  minimum_levels?: Partial<Record<PlatformAbility, PlatformLevel>>;
};

/**
 * TCK-1203 — l'entrée de la console refusée faute de second facteur, sur le compte ou sur ce jeton.
 * TCK-3040 (ADR-0142) — avec le niveau de l'APPELANT, que l'API joint au refus (`level`) : l'écran l'annonce. Absent
 * (API plus ancienne, profil absent ou valeur inconnue), l'écran ne nomme aucun niveau.
 */
export type RefusDoubleFacteur = { readonly doubleFacteur: CodeDoubleFacteur; readonly niveau?: PlatformLevel };

/** TCK-3040 — le niveau joint à un refus de l'API, s'il en est un connu ; jamais deviné. */
export function niveauDuRefus(donnees: unknown): PlatformLevel | undefined {
  const level = donnees && typeof donnees === 'object' ? (donnees as { level?: unknown }).level : undefined;
  return (PLATFORM_LEVELS as readonly unknown[]).includes(level) ? (level as PlatformLevel) : undefined;
}

/**
 * Les gestes de l'opérateur, lus avec SON jeton (jamais celui d'une session d'impersonation).
 * Rend `null` quand l'API refuse (403 : pas d'opérateur actif) ; toute autre erreur remonte.
 *
 * TCK-1203 — un 403 de second facteur n'est PAS « pas d'opérateur » : `EnsureSuperAdmin` l'oppose
 * à tout niveau (`viewer` et `support` compris) sans 2FA, et à un jeton qui ne l'a pas vue. Confondu
 * avec `null`, il renvoyait l'opérateur vers `/app` sans jamais lui demander son code.
 */
export async function fetchPlatformAbilities(
  token: string,
): Promise<PlatformAbilities | RefusDoubleFacteur | null> {
  try {
    const res = await apiRequest<{ data: PlatformAbilities }>('/api/admin/me/abilities', { token });
    return res.data;
  } catch (err) {
    if (err instanceof ApiError && err.status === 403) {
      const code = codeDoubleFacteur(err);
      if (!code) return null;
      const niveau = niveauDuRefus(err.data);
      return niveau ? { doubleFacteur: code, niveau } : { doubleFacteur: code };
    }
    throw err;
  }
}
