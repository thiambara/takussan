import { isAgencyAdmin, isAgent } from '@/lib/roles';
import type { UserRole } from '@/types/user';

/**
 * TCK-2641 (décision 3a), TCK-3505 (P291.04 ; ADR-0031, amendement du 2026-12-24) — qui ouvre la fiche d'un
 * bailleur (`/app/owners/{id}`) : l'admin d'agence, et l'agent qui tient `owners.update` dans l'espace ouvert
 * (`OwnerProfilePolicy::viewDetail`). Le SEUL prédicat de cette règle : la garde de la page
 * (`assertCanReachOwnerAccount`), le lien du carnet et celui de la fiche du bien le lisent tous (vérification
 * adverse de TCK-2639, d1 : la fiche du bien offrait le lien au super-admin par `isAdmin`, et la page le
 * renvoyait vers `/app`).
 *
 * `capacites` : celles du profil actif (`capacitesPourLaFiche`) ; `null` (lecture en panne) n'ouvre rien.
 */
export function ouvreLaFicheDuBailleur(roles: readonly UserRole[], capacites: readonly string[] | null): boolean {
  return isAgencyAdmin([...roles]) || (isAgent([...roles]) && (capacites ?? []).includes('owners.update'));
}
