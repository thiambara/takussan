import type { Profile } from '@/types/profile';

/**
 * TCK-3302 (P278.01) — cette personne est-elle présentée « agent » sur sa fiche publique ? La règle de l'API
 * (`PublicProfileFacts::rolesPublics()`) : un profil d'agent actif, ou l'administration d'une agence `standard`,
 * dans n'importe lequel de ses espaces — pas seulement l'espace actif, que dit `user.roles`.
 *
 * `profils` est la réponse de `GET /api/me/profiles`, qui ne rend que des profils actifs.
 */
export function estAgentSurSaFichePublique(profils: readonly Pick<Profile, 'type' | 'agency'>[]): boolean {
  return profils.some((p) => p.type === 'agent' || (p.type === 'agency_admin' && p.agency?.kind === 'standard'));
}
