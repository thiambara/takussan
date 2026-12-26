import type { TeamSuspensionAction } from '@/lib/queries/team-suspension';
import type { AdminAgencyUserRow } from '@/types/admin-users';

/** Statuts de profil que `TeamMemberSuspensionService` pose — et donc qu'il sait lever. */
const SUSPENDED = new Set(['suspended', 'blocked']);

/**
 * TCK-587 — le geste de suspension que la console propose pour une ligne, ou `null`.
 *
 * Jugé sur les profils de la ligne DANS cette agence (la liste les inclut :
 * `include=agentProfiles,ownerProfiles,agencyAdminProfiles`) :
 * - aucun profil connu ici, soi-même, ou l'administrateur principal → `null` — l'API refuse
 *   les deux derniers en 422, et un geste qui échoue n'a pas à être offert ;
 * - un profil actif → « Suspendre de l'agence » ;
 * - aucun actif et au moins un suspendu ou bloqué → « Réactiver dans l'agence ».
 *   Une invitation en attente n'est ni l'un ni l'autre : rien n'est proposé.
 */
export function suspensionOffer(
  row: AdminAgencyUserRow,
  agencyId: number,
  currentUserId: number,
  primaryAdminId: number | null,
): TeamSuspensionAction | null {
  if (row.id === currentUserId || row.id === primaryAdminId) return null;

  const here = [...personnelIci(row, agencyId), ...bailleurIci(row, agencyId)];

  if (here.some((p) => p.status === 'active')) return 'suspend';
  if (here.some((p) => SUSPENDED.has(p.status))) return 'reactivate';
  return null;
}

const personnelIci = (row: AdminAgencyUserRow, agencyId: number) =>
  [...(row.agent_profiles ?? []), ...(row.agency_admin_profiles ?? [])].filter((p) => p.agency_id === agencyId);
const bailleurIci = (row: AdminAgencyUserRow, agencyId: number) => (row.owner_profiles ?? []).filter((p) => p.agency_id === agencyId);

/**
 * TCK-3954 (P342.08) — le geste change-t-il ici l'accès à l'équipe ET l'accès de bailleur ? La confirmation le dit
 * alors. Même règle que l'API (`TeamMemberSuspensionService::changes`) : suspendre prend les profils actifs,
 * réactiver ceux que la suspension a posés.
 */
export function prendLesDeuxAcces(row: AdminAgencyUserRow, agencyId: number, action: TeamSuspensionAction): boolean {
  const change = (p: { readonly status: string }) => (action === 'suspend' ? p.status === 'active' : SUSPENDED.has(p.status));
  return personnelIci(row, agencyId).some(change) && bailleurIci(row, agencyId).some(change);
}
