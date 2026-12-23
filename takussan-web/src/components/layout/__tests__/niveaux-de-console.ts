import type { ApiSimulee } from '@/test/api-simulee';
import type { PlatformAbilities } from '@/lib/platform-abilities';

/**
 * TCK-3035 — les gestes que l'API rend pour chaque niveau (`PlatformAbility::forLevel`), pour les tests de la colonne.
 * Ce sont des DONNÉES de test, comme une réponse de `GET /api/admin/me/abilities` : la colonne ne les recopie jamais.
 */
export const VIEWER: PlatformAbilities = {
  level: 'viewer',
  abilities: ['platform.console.access', 'platform.reports.view', 'platform.health.view', 'platform.agencies.view'],
};

export const SUPPORT: PlatformAbilities = {
  level: 'support',
  abilities: [
    ...VIEWER.abilities,
    'platform.users.view',
    'platform.users.support',
    'platform.users.block',
    'platform.moderation.view',
    'platform.search.global',
    'platform.radar.operate',
  ],
};

/** Les chemins que Laravel reçoit pour les pastilles de file (`@/lib/queries/super-admin-queues`). */
export const FILES = {
  kyc: '/api/admin/kyc',
  moderation: '/api/admin/moderation',
  passages: '/api/admin/agency-upgrade-requests/pending-count',
  echecs: '/api/admin/jobs/failed',
} as const;

const page = (total: number) => ({ data: [], meta: { total, current_page: 1, last_page: 1, per_page: 1 } });

/** Sert les quatre files avec leurs comptes. */
export function servirLesFiles(api: ApiSimulee, comptes = { kyc: 0, moderation: 0, passages: 0, echecs: 0 }) {
  api
    .sur('GET', FILES.kyc, page(comptes.kyc))
    .sur('GET', FILES.moderation, page(comptes.moderation))
    .sur('GET', FILES.passages, { count: comptes.passages })
    .sur('GET', FILES.echecs, page(comptes.echecs));
}
