import type { AgencyRoleAssignment } from '@/types/agency-role';
import type { UserRole, UserStatus } from './user';
import type { AvecAutresDevises } from '@/lib/format/par-devise';

/**
 * TCK-133 — row shape for the agency-scoped users table. The backend
 * returns raw User Eloquent attributes (UserAdminController::index uses
 * `$paginator->items()`), so all fields are snake_case. Keep this list
 * aligned with `ADMIN_USERS_FIELDS` in `lib/queries/admin-users.ts`.
 *
 * TCK-278 — `roles` est désormais dérivé des profils polymorphes côté
 * backend (cf. `User::profileTypes()` / Règle 5 du models-spec). Le format
 * historique `{name}[]` reste supporté pour les vues admin détaillées
 * qui exposent un détail par-agence ; les listings utilisent l'array de
 * strings exposé via `UserResource`.
 */
export type AdminAgencyUserRow = {
  id: number;
  first_name: string;
  last_name: string;
  /** P220.04 — nul pour un compte créé par téléphone. */
  email: string | null;
  phone: string | null;
  status: UserStatus;
  last_login_at: string | null;
  created_at: string;
  roles?: Array<UserRole | { name: UserRole }>;
  /**
   * TCK-589 — second facteur du membre. Optionnel : absent quand la liste ne l'a pas demandé
   * (sparse fieldset). La colonne affiche alors « Non communiquée », jamais « Non activée » —
   * un champ absent n'est pas un `false`.
   */
  two_factor_enabled?: boolean;
  /**
   * TCK-587 — profils chargés par `include=` : la console y lit le statut du membre DANS
   * l'agence (suspendu ou non), que `status` — celui du compte — ne dit pas.
   */
  agent_profiles?: readonly AdminAgencyProfileRow[];
  owner_profiles?: readonly AdminAgencyProfileRow[];
  agency_admin_profiles?: readonly AdminAgencyProfileRow[];
  /**
   * TCK-2665 (`include=team_summary`) — ce que le membre porte DANS l'agence. Absents sans l'include.
   * `commissions_due_amount` n'est rendu qu'à qui lit l'argent de l'agence (`payouts.approve` ou
   * `reports.view_agency`) : sans la clé, la colonne n'existe pas (TCK-2667, AC4) — absent n'est pas 0.
   */
  properties_followed_count?: number;
  commissions_due_amount?: number;
  /** P268.07 — la devise de ce dû ; une autre devise suit dans `other_currencies`. */
  currency?: string | null;
  other_currencies?: AvecAutresDevises<'commissions_due_amount'>['other_currencies'];
  current_absence?: AdminAgencyCurrentAbsence | null;
  /** La création de son premier profil dans l'agence : « Dans l'équipe depuis ». */
  joined_at?: string | null;
};

/** TCK-2665 — l'absence EN COURS d'un membre, et qui le couvre (nom seul, sans coordonnée). */
export type AdminAgencyCurrentAbsence = {
  starts_at: string;
  ends_at: string;
  substitute: { id: number; name: string } | null;
};

/**
 * TCK-2665, TCK-2667 — les comptes des pastilles, sur l'ensemble filtré HORS `filter[role]`.
 * `staff` : le personnel (agent OU administrateur), « Tous » — pas `agent + agency_admin`.
 */
export type AdminAgencyUsersCounts = {
  agent: number;
  agency_admin: number;
  owner: number;
  staff?: number;
  absent: number;
};

/** TCK-587 — la part d'un profil dont la console a besoin. */
export type AdminAgencyProfileRow = {
  agency_id: number;
  status: string;
};

export type AdminAgencyUsersResponse = {
  data: AdminAgencyUserRow[];
  meta: {
    total: number;
    current_page: number;
    last_page?: number;
    per_page?: number;
    /**
     * TCK-1770 — les affectations de rôle des lignes de la page, rendues sur demande
     * (`with_role_assignments=1`) à qui attribue les rôles de l'agence (`team.assign_role`).
     */
    role_assignments?: AgencyRoleAssignment[];
    /** TCK-2665 — rendus pour une agence active (hors super-admin sans agence). */
    counts?: AdminAgencyUsersCounts;
  };
};

export type AdminUserStatusFilter = '' | 'active' | 'inactive' | 'blocked';
export type AdminUserRoleFilter =
  | ''
  | 'agency_admin'
  | 'agent'
  | 'owner'
  | 'tenant'
  | 'customer'
  | 'service_provider';
