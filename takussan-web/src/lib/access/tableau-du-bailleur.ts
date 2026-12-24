import { cheminsDEntree } from '@/lib/access/pages-admin';
import { accesAdmin, capacitesDeLectureDuProfilActif } from '@/lib/access/pages-admin-server';
import { isAdmin, isOwner } from '@/lib/roles';
import type { User } from '@/types/user';

/**
 * TCK-2260 (P116.07) — qui ouvre la vue bailleur (vue d'ensemble de `/app/reports`, TCK-2628), comme l'API
 * (`DashboardOwnerController`) : le bailleur par son profil, et l'admin qui détient `reports.view_agency`.
 * Le super-admin n'y a plus de cas à part (TCK-3091, ADR-0144 § 4). Lu par la garde de la vue (`garderLaVueDEnsemble`) et de l'onglet Reversements.
 *
 * `null` : capacités illisibles (panne) — à chaque appelant de dire s'il refuse ou dégrade.
 */
export async function vueBailleurOuverte(user: User): Promise<boolean | null> {
  if (isOwner(user.roles)) return true;
  if (!isAdmin(user.roles)) return false;
  const capacites = await capacitesDeLectureDuProfilActif();
  if (capacites === null) return null;
  return capacites.includes('reports.view_agency');
}

/** Où va l'admin à qui la vue est fermée : la première page qu'il peut ouvrir, comme `garderPageAdmin`. */
export async function repliDeLaVueBailleur(user: User): Promise<string> {
  // TCK-2921 — une page du personnel (réglages de bail) n'est pas un repli.
  return cheminsDEntree(await accesAdmin(user))[0] ?? '/app';
}
