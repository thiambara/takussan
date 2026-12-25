/**
 * TCK-279 — rôles personnalisés par agence.
 *
 * Le backend est la source de vérité : `docs/models-spec.md` §52 et §53. Ces
 * types décrivent ce que l'API rend, ils ne le redéfinissent pas.
 */

/** Type de profil métier ciblé par un rôle (`AgencyRoleBaseType` côté API). */
export type AgencyRoleBaseType = 'agent' | 'agency_admin' | 'owner' | 'service_provider';

/**
 * Les types dont le PROFIL porte un rôle, et que `PATCH /profiles/{p}/agency-role` accepte.
 *
 * `service_provider` en est absent : son rôle est porté par la collaboration avec l'agence, pas par le
 * profil (ADR-0016, TCK-315).
 */
export const ASSIGNABLE_BASE_TYPES = ['agent', 'agency_admin', 'owner'] as const;
export type AssignableBaseType = (typeof ASSIGNABLE_BASE_TYPES)[number];

/**
 * TCK-3707 (P311.03) — les types que l'éditeur laisse créer ou cloner : ceux qu'un écran attribue (la
 * fiche d'un membre de l'équipe). Aucun écran n'attribue un rôle de bailleur ou de prestataire ; les
 * rôles existants de ces deux types restent lisibles, modifiables et supprimables.
 */
export const CREATABLE_BASE_TYPES: readonly AgencyRoleBaseType[] = ['agent', 'agency_admin'];

export function isCreatableBaseType(type: AgencyRoleBaseType): boolean {
  return CREATABLE_BASE_TYPES.includes(type);
}

/** Valeur d'une capacité, de la forme `<domaine>.<verbe>`. */
export type CapabilityValue = string;

export interface AgencyRole {
  readonly id: number;
  readonly agency_id: number;
  readonly name: string;
  readonly base_profile_type: AgencyRoleBaseType;
  readonly description: string | null;
  readonly is_system: boolean;
  readonly is_clonable: boolean;
  /** Liste plate de valeurs — présente quand la relation est chargée. */
  readonly capabilities?: readonly CapabilityValue[];
  /** Nombre de profils portant ce rôle — alimente le 409 de suppression. */
  readonly profiles_count?: number;
  /**
   * TCK-3507 — le lecteur porte ce rôle et n'est pas l'administrateur principal : l'API refuse qu'il le change
   * (403 `agency_role.own_role`). Absent d'une réponse antérieure.
   */
  readonly own_role_locked?: boolean;
  readonly created_at?: string;
  readonly updated_at?: string;
}

/** `GET /api/capabilities` — catalogue plateforme, groupé par domaine. */
export interface CapabilityCatalogue {
  readonly domains: readonly {
    readonly domain: string;
    readonly capabilities: readonly CapabilityValue[];
  }[];
  readonly total: number;
  /**
   * Capacités réservées à la PLATEFORME. La matrice d'édition doit les
   * **griser** : l'API les refuse en 422, et une case cochable qui rend 422
   * est un défaut d'UI, pas une garde.
   */
  readonly platform_reserved: readonly CapabilityValue[];
  /**
   * TCK-587 (ADR-0031 §4) — capacités qu'aucun geste ne juge encore, avec le
   * ticket ou la dette qui les branchera. La matrice les signale « sans effet
   * pour l'instant ». TCK-2676 : elles ne sont plus **cochables**, passent en bas de
   * leur domaine et sortent du compte ; une capacité déjà accordée est conservée.
   * Absent d'une réponse antérieure à TCK-587.
   */
  readonly not_enforced?: readonly NotEnforcedCapability[];
  /**
   * P291.08 (TCK-3445) — par capacité, celles qu'elle demande et les types de profil où elle agit.
   * Un affichage : les policies de l'API restent seules juges. Absent d'une réponse antérieure.
   */
  readonly effects?: readonly CapabilityEffect[];
}

export interface CapabilityEffect {
  readonly capability: CapabilityValue;
  readonly requires: readonly CapabilityValue[];
  readonly effective_for: readonly AgencyRoleBaseType[];
}

export interface NotEnforcedCapability {
  readonly capability: CapabilityValue;
  readonly ticket: string;
}

export interface CreateAgencyRoleInput {
  readonly name: string;
  readonly base_profile_type: AgencyRoleBaseType;
  readonly description?: string | null;
  /** Clone d'un rôle de la MÊME agence et du MÊME `base_profile_type`. */
  readonly clone_from?: number | null;
}

export interface UpdateAgencyRoleInput {
  readonly name?: string;
  readonly description?: string | null;
  readonly is_clonable?: boolean;
}

/**
 * `PATCH /api/profiles/{profile}/agency-role`.
 *
 * ⚠️ `profile_type` est obligatoire **dans le corps** : les profils sont
 * polymorphes, l'id 12 existe simultanément dans `agent_profiles`,
 * `owner_profiles` et `agency_admin_profiles`. Un id nu ne désigne rien.
 */
export interface AssignAgencyRoleInput {
  readonly profile_type: AssignableBaseType;
  readonly agency_role_id: number;
}

/**
 * `GET /api/agencies/{agency}/role-assignments` — ce que porte chaque profil
 * agence-scopé des utilisateurs demandés.
 *
 * Un utilisateur peut apparaître PLUSIEURS fois : rien n'interdit d'être à la
 * fois agent et propriétaire dans la même agence, et ces deux profils portent
 * chacun leur rôle. La console Équipe affiche donc une liste, pas une valeur.
 */
export interface AgencyRoleAssignment {
  readonly profile_id: number;
  readonly profile_type: AssignableBaseType;
  readonly user_id: number;
  readonly agency_role_id: number;
  readonly agency_role_name: string | null;
  /**
   * TCK-2364 (P241.02) — sur la ligne d'un profil `agent` seulement : son taux de commission, en
   * pourcentage, ou `null` (taux nul).
   */
  readonly commission_rate?: number | null;
}

/** TCK-2364 — corps de `PATCH /api/profiles/{agent_profile}/commission-rate`. */
export interface SetAgentCommissionRateInput {
  readonly commission_rate: number | null;
}

/** Profil bloquant la suppression d'un rôle — corps du 409. */
export interface BlockingProfile {
  readonly id: number;
  readonly type: AgencyRoleBaseType;
  readonly user_id: number | null;
  readonly display_name: string | null;
}
