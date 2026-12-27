import { useAuth } from '@/context/AuthContext';
import { isCustomerOnly } from '@/lib/roles';
import type { UserRole } from '@/types/user';

/**
 * P376.01 (TCK-4076) — « Mes paiements » d'un compte qui tient AUSSI un profil (agent, bailleur, administrateur,
 * prestataire). `/app/payments` lui montre l'argent de son activité, et mène l'administrateur à « Argent » : ce qu'il
 * paie lui-même, son loyer d'abord, a sa page.
 */
export const HREF_MES_PAIEMENTS = '/app/payments/mine';

/** Le compte lit-il ses propres paiements à part de ceux de son activité ? */
export function paieAPart(roles: UserRole[] | undefined): boolean {
  return roles !== undefined && !isCustomerOnly(roles);
}

/** La page où ce compte paie ce qu'il doit. */
export function hrefDeMesPaiements(roles: UserRole[] | undefined): string {
  return paieAPart(roles) ? HREF_MES_PAIEMENTS : '/app/payments';
}

/** `paieAPart` et `hrefDeMesPaiements` du compte connecté. */
export function useMesPaiements(): { readonly aPart: boolean; readonly href: string } {
  const roles = useAuth().user?.roles;
  return { aPart: paieAPart(roles), href: hrefDeMesPaiements(roles) };
}
