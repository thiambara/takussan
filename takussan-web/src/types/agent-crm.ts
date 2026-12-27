/**
 * TCK-591 — formes des réponses du CRM de l'agent (rapprochement, passation,
 * absences, flux d'agenda, actions en masse). Alignées sur les contrôleurs de `takussan-api`.
 */

export interface MatchingProperty {
  id: number;
  title: string;
  slug: string | null;
  type: string;
  contract_type: string;
  price: string | number;
  bedrooms: number | null;
  visibility: 'public' | 'private';
  /** TCK-4091 (P391.02) — il a une page publique (ADR-0097) : lui seul s'envoie. */
  is_online: boolean;
  status: string;
  city: string | null;
  neighborhood: string | null;
  /** TCK-3544 (P300.10) — un bail l'occupe aujourd'hui ; `occupied_until` : sa fin, `null` sans terme. */
  occupied?: boolean;
  occupied_until?: string | null;
}

export interface MatchingCustomer {
  /** `null` quand l'appelant ne peut pas lire la fiche : le prospect reste compté, sans nom. */
  id: number | null;
  name: string | null;
  pipeline_stage: string | null;
}

export type PortfolioCategory =
  | 'tasks'
  | 'visits'
  | 'maintenance'
  | 'responsible_properties'
  | 'held_properties'
  | 'collaborations'
  | 'customers'
  // TCK-2170 (P204.04) — les demandes de contact non traitées dont il est le destinataire.
  | 'contact_leads'
  // TCK-3301 (P275.08) — les bailleurs dont il est le référent du mandat.
  | 'owner_referents';

export interface MemberPortfolio {
  user_id: number;
  portfolio: Record<PortfolioCategory, number>;
  transferable: PortfolioCategory[];
  pending: PortfolioCategory[];
  /** P275.06 (TCK-3339) — ce qu'il laisse d'ouvert, à part du portefeuille. */
  traces?: MemberTraces;
}

/** Le sort des invitations d'équipe ouvertes d'un partant ; absent, elles restent bloquées. */
export type OpenInvitationsChoice = 'take_over' | 'revoke';

export interface MemberTraces {
  open_invitations: number;
  can_take_over_invitations: boolean;
  can_revoke_invitations: boolean;
  /** P275.07 (TCK-3341) — ses liens de partage encore ouverts sur les pièces de l'agence. */
  open_share_links: number;
}

export interface AgentAbsence {
  id: number;
  absent: { id: number; name: string } | null;
  substitute: { id: number; name: string } | null;
  starts_at: string | null;
  ends_at: string | null;
  status: 'scheduled' | 'active' | 'expired' | 'revoked';
  reason: string | null;
  /** TCK-2666 — le remplaçant peut agir à la place de l'absent : une délégation liée EN COURS. */
  substitute_can_act?: boolean;
  /** TCK-2666 — la dernière délégation liée à l'absence, s'il y en a une. */
  delegation_id?: number | null;
}

export interface CalendarFeedState {
  active: boolean;
  created_at?: string | null;
  last_accessed_at?: string | null;
  /**
   * TCK-2887 (ADR-0121) — rendu à la création ET à la relecture (`GET`), au titulaire seul ;
   * `null` pour un lien sans copie (antérieur) ; ABSENT sous impersonation.
   */
  url?: string | null;
}

export type BulkFailureReason =
  | 'not_found'
  | 'forbidden'
  | 'unchanged'
  | 'invalid_target'
  | 'invalid_status'
  | 'already_archived'
  | 'has_open_lease';

export interface BulkFailure {
  id: number;
  reason: BulkFailureReason | string;
}

export interface BulkResult {
  updated: number;
  updated_ids: number[];
  /** TCK-603 — `bulk-assign` seulement : la cible était déjà l'agent responsable. Ni un refus, ni un changement. */
  unchanged?: number;
  unchanged_ids?: number[];
  failed: BulkFailure[];
}

/** Une ligne liée à la fiche client (visite, réservation, bail), réduite à ce que l'onglet affiche. */
export interface CustomerLinkedRecord {
  id: number;
  status: string | null;
  /** Visite : `scheduled_at` ; réservation et bail : `start_date`. */
  date: string | null;
  end_date?: string | null;
  reference_number?: string | null;
  property: { id: number; title: string } | null;
}

/** TCK-591 §3 — une tâche de « Mes tâches », avec ce à quoi elle se rattache, en clair. */
export interface AgentTask {
  id: number;
  title: string;
  status: 'open' | 'in_progress' | 'done' | 'cancelled';
  priority: 'low' | 'medium' | 'high';
  due_at: string | null;
  /** `label` et `phone` sont `null` pour qui ne passe pas le contrôle de rattachement. */
  taskable: { type: 'customer' | 'property'; id: number; label: string | null; phone: string | null } | null;
  /** TCK-617 — le parent (bien, client) est supprimé : la tâche reste listée, marquée, sans lien. */
  parent_deleted?: boolean;
  assignee: { id: number; name: string } | null;
}

export type TaskDue = 'overdue' | 'today' | 'upcoming' | 'none';

export interface TaskableOption {
  id: number;
  label: string;
}

export interface AgencyStaffMember {
  id: number;
  name: string;
  /** TCK-3701 — lit-il la fiche nommée par `reads_customer` ? Absent : pas demandé, ou l'API n'a rien rendu. */
  readsCustomer?: boolean;
}
