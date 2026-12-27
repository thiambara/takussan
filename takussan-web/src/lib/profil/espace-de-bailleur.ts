import { resolveAgencyOrNull } from '@/lib/access/server-guards';
import { resoudrePersona, typeDuProfilActif } from '@/lib/navigation/personas';
import { isAdmin, isAgent, isOwner } from '@/lib/roles';
import { getToken } from '@/lib/session';
import type { User } from '@/types/user';

/**
 * TCK-3958 (P342.09) — un membre du personnel, aussi bailleur, est-il dans son espace de BAILLEUR d'une agence
 * standard ? « Baux », « Interventions », l'agenda et « Biens » ouvrent alors la vue du bailleur, bornée par
 * `as_landlord` à ce dont il est le bailleur : ses rôles, qui additionnent ses profils, ne le disent pas.
 *
 * Faux pour qui n'a que l'un des deux : le bailleur seul a déjà cette vue, et l'API la borne sans filtre. Faux
 * aussi pour l'hôte (agence `individual`), dont l'espace est unique ; dans le doute (agence illisible), rien ne
 * change. Le profil est celui que `/api/auth/me` a lié, comme pour « Paiements ».
 */
export async function dansSonEspaceDeBailleur(user: Pick<User, 'roles' | 'agency_id' | 'active_profile_id'>): Promise<boolean> {
  const { roles } = user;
  if (!isOwner(roles) || !(isAgent(roles) || isAdmin(roles))) return false;
  if (resoudrePersona({ roles, typeProfilActif: typeDuProfilActif(user.active_profile_id) }) !== 'bailleur') return false;
  if (!isAdmin(roles)) return true;
  const token = await getToken();
  if (!token || !user.agency_id) return false;
  return (await resolveAgencyOrNull(token, user.agency_id, 'dansSonEspaceDeBailleur'))?.kind === 'standard';
}
