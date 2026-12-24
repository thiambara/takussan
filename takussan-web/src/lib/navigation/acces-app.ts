import type { UserRole } from '@/types/user';
import { isAdmin, isAgent, isOwner } from '@/lib/roles';

/**
 * Qui voit quelle porte de `/app` — écrit UNE fois pour les deux barres qui y mènent : la barre
 * latérale de `/app` (`AppSidebar`) et le menu de la navbar publique (`Navbar`, TCK-641/642).
 *
 * *Deux listes de rôles finissent toujours par diverger, une liste partagée non* : la navbar
 * publique ne recopie pas la condition d'`AppSidebar`, elle l'importe.
 */

export const HREF_MES_BIENS = '/app/properties';
export const HREF_CREDITS = '/app/credits';

/**
 * `/app/properties` — la même règle que la garde de son layout (`assertCanReachAgentArea`,
 * `lib/auth/guards.ts`) : agent, bailleur ou administrateur. Une entrée montrée à qui la garde
 * renvoie serait un lien qui mène à un refus. `acces-app.test.ts` éprouve l'accord des deux.
 */
export function peutOuvrirMesBiens(roles: UserRole[]): boolean {
  return isAgent(roles) || isOwner(roles) || isAdmin(roles);
}

/** Dépenser les crédits de l'espace : la capacité que l'API exige pour lire le portefeuille. */
export const CAPACITE_PORTEFEUILLE = 'boost.spend';

/**
 * `/app/credits` — le portefeuille de l'espace (TCK-633 lot F, ADR-0061 §1). TCK-3441 (P291.06) : jugé
 * sur `boost.spend`, comme l'API (`CreditLotPolicy`), et non sur le rôle d'administrateur, qu'un rôle
 * personnalisé peut priver de la capacité. `null` : capacités pas encore lues, donc rien. Elles ne se
 * lisent que pour le personnel ({@link lireLePortefeuille}).
 */
export function voitLePortefeuille(roles: UserRole[], capacites: readonly string[] | null): boolean {
  return lireLePortefeuille(roles) && (capacites ?? []).includes(CAPACITE_PORTEFEUILLE);
}

/** Le personnel d'une agence, seul dont les capacités se lisent. */
export function lireLePortefeuille(roles: UserRole[]): boolean {
  return isAgent(roles) || isAdmin(roles);
}
