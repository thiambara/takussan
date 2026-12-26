'use client';

/**
 * TCK-279 — rôles personnalisés d'une agence.
 *
 * Toutes les lectures passent par `useApiQuery`, qui sérialise les paramètres
 * spatie (`fields[]`, `filter[]`, `include=`, `sort=`) — cf.
 * `docs/spatie-query-builder.md`.
 *
 * ⚠️ Les chemins portent `/api` : `useApiQuery`/`useApiMutation` ne l'ajoutent
 * pas. L'oublier rend un `net::ERR_FAILED` par CORS, pas un 404 lisible.
 */

import { useApiMutation, useApiQuery } from '@/hooks/useApiQuery';
import type { ApiResponse, PaginatedResponse } from '@/types/api';
import type {
  AgencyRole,
  AgencyRoleAssignment,
  AssignAgencyRoleInput,
  CapabilityValue,
  CreateAgencyRoleInput,
  SetAgentCommissionRateInput,
  UpdateAgencyRoleInput,
} from '@/types/agency-role';
import { cheminApi } from '@/lib/chemin-api';

export const agencyRoleKeys = {
  all: ['agency-roles'] as const,
  list: (agencyId: number) => ['agency-roles', 'list', agencyId] as const,
  detail: (agencyId: number, roleId: number) =>
    ['agency-roles', 'detail', agencyId, roleId] as const,
  assignments: (agencyId: number, userIds: readonly number[]) =>
    ['agency-roles', 'assignments', agencyId, [...userIds].sort((a, b) => a - b)] as const,
};

/**
 * Les capacités de l'utilisateur COURANT changent quand un rôle change ou
 * qu'un profil est réaffecté — celui qui édite peut être celui qui perd un
 * bouton. `useCan` lit `['me','capabilities']` ; sans cette clé dans les
 * invalidations, l'interface resterait sur son ancien verdict jusqu'au
 * prochain `staleTime` de 5 minutes.
 *
 * Écrit ici en littéral plutôt qu'importé de `@/hooks/useCan` : ce module
 * n'a aucune autre raison de dépendre d'un hook, et l'inverse créerait un
 * cycle avec les invalidations que `useCan` documente.
 */
const ME_CAPABILITY_KEY = ['me', 'capabilities'] as const;

/**
 * Sparse fieldset de la liste — obligatoire (principe non négociable côté
 * front). `capabilities` vient de l'`include`, pas de `fields`.
 */
const LIST_FIELDS = [
  'id',
  'agency_id',
  'name',
  'base_profile_type',
  'description',
  'is_system',
  'is_clonable',
] as const;

/** `GET /api/agencies/{agency}/roles` */
export function useAgencyRoles(agencyId: number, enabled = true) {
  return useApiQuery<PaginatedResponse<AgencyRole>>(
    agencyRoleKeys.list(agencyId),
    cheminApi`/api/agencies/${agencyId}/roles`,
    {
      enabled: enabled && Number.isFinite(agencyId) && agencyId > 0,
      params: {
        fields: { agency_roles: [...LIST_FIELDS] },
        include: ['capabilities'],
        sort: 'name',
        per_page: 100,
      },
    },
  );
}

/**
 * `GET /api/agencies/{agency}/role-assignments` — quel rôle porte le profil
 * de chacun des utilisateurs listés, DANS cette agence.
 *
 * `user_ids` est obligatoire côté serveur : la question « quels sont tous les
 * profils de l'agence » n'a pas de réponse bornée, et une troncature
 * silencieuse afficherait « — » à des membres qui ont bien un rôle.
 * L'appelant demande donc exactement les lignes qu'il affiche.
 *
 * ⚠️ La liste voyage via `extra`, donc SÉRIALISÉE EN VIRGULES
 * (`?user_ids=3,7`) — `buildQueryString` applique `String(value)` sur chaque
 * valeur d'`extra`, il ne sait pas produire de `user_ids[]=`. Le contrôleur
 * découpe. Passer par un `filter[…]` aurait été un abus : ce n'est pas un
 * filtre spatie sur un modèle listé, c'est l'argument de la question.
 */
export function useAgencyRoleAssignments(agencyId: number, userIds: readonly number[]) {
  return useApiQuery<ApiResponse<AgencyRoleAssignment[]>>(
    agencyRoleKeys.assignments(agencyId, userIds),
    cheminApi`/api/agencies/${agencyId}/role-assignments`,
    {
      enabled: Number.isFinite(agencyId) && agencyId > 0 && userIds.length > 0,
      params: { extra: { user_ids: userIds.join(',') } },
      staleTime: 15_000,
    },
  );
}

/** `POST /api/agencies/{agency}/roles` — création, éventuellement par clonage. */
export function useCreateAgencyRole(agencyId: number) {
  return useApiMutation<ApiResponse<AgencyRole>, CreateAgencyRoleInput>(
    { path: cheminApi`/api/agencies/${agencyId}/roles`, method: 'POST' },
    { invalidate: [agencyRoleKeys.all] },
  );
}

/**
 * `PATCH /api/agencies/{agency}/roles/{role}` — nom, description, clonabilité.
 *
 * `base_profile_type` n'est délibérément pas modifiable : le changer
 * réaffecterait en silence des profils d'un type à un autre.
 */
export function useUpdateAgencyRole(agencyId: number, roleId: number) {
  return useApiMutation<ApiResponse<AgencyRole>, UpdateAgencyRoleInput>(
    { path: cheminApi`/api/agencies/${agencyId}/roles/${roleId}`, method: 'PATCH' },
    // TCK-1770 — la liste des membres porte le nom des rôles (`meta.role_assignments`).
    {
      // L'éditeur garde la saisie d'après la lecture (`useSaisieRelue`) : il la dirait encore modifiée.
      attendreLaRelecture: true,
      invalidate: [agencyRoleKeys.all, agencyRoleKeys.detail(agencyId, roleId), ['admin-users', 'list']],
    },
  );
}

/**
 * `DELETE /api/agencies/{agency}/roles/{role}`.
 *
 * Rend **409** avec la liste des profils en cause quand le rôle est encore
 * porté — l'appelant doit traiter ce cas, ce n'est pas une erreur inattendue
 * mais une réponse prévue par la spec (AC5).
 */
export function useDeleteAgencyRole(agencyId: number) {
  return useApiMutation<{ message: string }, number>(
    {
      path: (roleId) => cheminApi`/api/agencies/${agencyId}/roles/${roleId}`,
      method: 'DELETE',
    },
    {
      invalidate: [agencyRoleKeys.all],
      retirer: ({ variables: roleId }) => [{ cle: agencyRoleKeys.list(agencyId), estElle: (r: AgencyRole) => r.id === roleId }],
    },
  );
}

/**
 * `PUT /api/agencies/{agency}/roles/{role}/capabilities` — par gestes
 * (P330.07) : ce qui est ajouté et ce qui est retiré, jamais la liste entière, qui
 * rendait une capacité qu'un autre administrateur venait de retirer.
 */
export function useChangeRoleCapabilities(agencyId: number, roleId: number) {
  return useApiMutation<ApiResponse<AgencyRole>, { add_capabilities: readonly CapabilityValue[]; remove_capabilities: readonly CapabilityValue[] }>(
    {
      path: cheminApi`/api/agencies/${agencyId}/roles/${roleId}/capabilities`,
      method: 'PUT',
    },
    {
      // Les cases cochées se comptent contre la lecture : elles paraîtraient encore à enregistrer.
      attendreLaRelecture: true,
      invalidate: [
        agencyRoleKeys.all,
        agencyRoleKeys.detail(agencyId, roleId),
        ME_CAPABILITY_KEY,
      ],
    },
  );
}

/**
 * `PATCH /api/profiles/{profile}/agency-role` — réaffecte un profil.
 *
 * ⚠️ `profile_type` voyage dans le CORPS, pas dans l'URL : un id nu ne
 * désigne pas un profil polymorphe. Refusé si le rôle cible n'est pas du même
 * `base_profile_type`, ou s'il retirerait `team.assign_role` au dernier
 * administrateur de l'agence (422 avec un message dédié).
 */
export function useAssignAgencyRole(profileId: number) {
  return useApiMutation<ApiResponse<unknown>, AssignAgencyRoleInput>(
    { path: cheminApi`/api/profiles/${profileId}/agency-role`, method: 'PATCH' },
    {
      // Le sélecteur compare son choix à la lecture : « Attribuer » resterait offert.
      attendreLaRelecture: true,
      invalidate: [agencyRoleKeys.all, ['admin-users'], ME_CAPABILITY_KEY],
    },
  );
}

/**
 * TCK-2364 (P241.02) — `PATCH /api/profiles/{agent_profile}/commission-rate` : le taux de commission
 * d'un agent, sous `team.assign_role`. `null` l'efface. La fiche le relit dans
 * `meta.role_assignments` de la liste des membres, d'où l'invalidation de `admin-users`.
 */
export function useSetAgentCommissionRate(profileId: number) {
  return useApiMutation<ApiResponse<unknown>, SetAgentCommissionRateInput>(
    { path: cheminApi`/api/profiles/${profileId}/commission-rate`, method: 'PATCH' },
    {
      // Le champ se referme sur le taux lu : il remontrerait l'ancien.
      attendreLaRelecture: true,
      invalidate: [agencyRoleKeys.all, ['admin-users']],
    },
  );
}
