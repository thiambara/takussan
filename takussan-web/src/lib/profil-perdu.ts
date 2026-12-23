import { ApiError } from '@/lib/api';

/**
 * TCK-3208 (P262.01 ; ADR-0004, amendement du 2026-12-23) — l'API a refusé une écriture (409) parce que le profil que
 * porte l'écran n'est plus actif : le membre a été suspendu ou retiré de l'agence. Rien n'est écrit.
 *
 * Un écran qui lit « 409 » comme un conflit métier (« déjà membre », « déjà prise ») écarte d'abord ce cas : la coque
 * le dit elle-même (`EspaceAccessible`).
 */
export function estProfilPerdu(erreur: unknown): boolean {
  return erreur instanceof ApiError && erreur.status === 409 && erreur.codeMetier === 'profile.no_longer_active';
}
