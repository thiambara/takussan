import type { User } from '@/types/user';

/**
 * Les comptes que juge la vue du bailleur (`dansSonEspaceDeBailleur`) : le personnel d'une agence aussi
 * bailleur, sous l'un puis l'autre de ses profils, et ceux dont rien ne doit changer.
 */
const compte = (id: number, roles: User['roles'], profil: string): User =>
  ({ id, first_name: 'Awa', last_name: 'Diop', roles, agency_id: 7, active_profile_id: profil }) as unknown as User;

export const AGENT_EN_BAILLEUR = compte(4, ['agent', 'owner', 'customer'], 'owner:4');
export const AGENT_EN_AGENT = compte(4, ['agent', 'owner', 'customer'], 'agent:4');
export const ADMIN_EN_BAILLEUR = compte(5, ['agency_admin', 'owner', 'customer'], 'owner:5');
export const ADMIN_EN_ADMIN = compte(5, ['agency_admin', 'owner', 'customer'], 'agency_admin:5');
export const BAILLEUR_SEUL = compte(3, ['owner', 'customer'], 'owner:3');
export const AGENT_SEUL = compte(2, ['agent', 'customer'], 'agent:2');
