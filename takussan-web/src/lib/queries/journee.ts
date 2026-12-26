'use client';

import { useApiMutation, useApiQuery } from '@/hooks/useApiQuery';
import { cheminApi } from '@/lib/chemin-api';
import { CONTACT_LEAD_FIELDS, filtreSpatieDesDemandes, type ContactLead } from '@/lib/queries/contact-leads';
import { relecturesDUneTache } from '@/lib/queries/relectures-des-taches';
import type { AgentTask } from '@/types/agent-crm';
import type { PaginatedResponse } from '@/types/api';
import type { PropertyVisit } from '@/types/visit';

/**
 * TCK-2596 — les lectures de « Ma journée » qu'aucun module ne portait. Les autres viennent de leur
 * module : visites du jour et à clore (`useVisitesDeLaVue`), tâches de la semaine (`useCalendar`).
 *
 * Les clés vivent SOUS celles des listes qu'elles recoupent (`['agent-crm', 'tasks']`,
 * `['contact-leads']`, `['customers']`) : cocher une tâche dans « Tâches » relit la journée, et
 * inversement.
 */
export const journeeQueryKeys = {
  taches: () => ['agent-crm', 'tasks', 'journee'] as const,
  demandes: (avant: string) => ['contact-leads', 'journee', avant] as const,
  relances: () => ['customers', 'journee', 'relances'] as const,
  prospects: () => ['customers', 'journee', 'prospects'] as const,
  /** Sous `['visits', 'list']` : un geste sur une visite (confirmer, clore…) relit la bande. */
  visitesDeLaSemaine: (debut: string, fin: string) => ['visits', 'list', 'journee', 'semaine', debut, fin] as const,
  /** TCK-2856 — sous `['customers']` : une fiche modifiée (relance, critères) relit les suggestions. */
  suggestions: () => ['customers', 'journee', 'suggestions'] as const,
};

/** Les seules colonnes que la bande de la semaine lit : le jour, et ce qui écarte une visite. */
export const VISITE_DE_LA_SEMAINE_FIELDS = ['id', 'scheduled_at', 'status', 'preferred_window'];

/**
 * Réserve r1 de la vérification de faf3f10da — mes visites de la semaine (lundi `debut` → dimanche
 * `fin`, jours de Dakar, UTC+0 sans heure d'été), lues à la MÊME source que la chronologie
 * (`/api/property-visits`, `filter[mine]`), pas à `/api/calendar` : l'agenda ne rend que les visites
 * `scheduled` et `confirmed`, et la bande disait « Libre » un jour dont la chronologie montrait une
 * visite faite. Le tri des statuts reste celui de `visiteALHeure`, côté pur. 100 est le plafond de
 * `per_page` de l'API (`HasQueryBuilder::PER_PAGE_MAX`), loin d'une semaine d'agent.
 */
export function useVisitesDeLaSemaine(debut: string, fin: string) {
  return useApiQuery<PaginatedResponse<PropertyVisit>>(journeeQueryKeys.visitesDeLaSemaine(debut, fin), '/api/property-visits', {
    params: {
      fields: { property_visits: VISITE_DE_LA_SEMAINE_FIELDS },
      filter: { mine: '1', scheduled_at_min: `${debut}T00:00:00Z`, scheduled_at_max: `${fin}T23:59:59Z` },
      sort: ['scheduled_at'],
      page: 1,
      per_page: 100,
    },
  });
}

/** Les colonnes d'une tâche de la journée. */
export const TACHE_DE_LA_JOURNEE_FIELDS = ['id', 'title', 'status', 'priority', 'due_at', 'taskable_id', 'taskable_type'];

/**
 * Mes tâches en retard et du jour (`filter[due]=overdue,today`, une liste : TCK-2595), assignées à
 * moi dans l'agence active (`filter[assigned_to]=me`). Les tâches faites du jour restent : cocher ne
 * fait pas disparaître la ligne.
 */
export function useTachesDeLaJournee() {
  return useApiQuery<PaginatedResponse<AgentTask>>(journeeQueryKeys.taches(), '/api/tasks', {
    params: {
      fields: { tasks: TACHE_DE_LA_JOURNEE_FIELDS },
      filter: { assigned_to: 'me', due: 'overdue,today' },
      sort: ['due_at'],
      page: 1,
      per_page: 50,
    },
    staleTime: 30_000,
  });
}

/**
 * Les demandes qui m'attendent depuis plus de 24 h (TCK-2583) : à moi, non traitées, reçues avant
 * `avant`. Les plus anciennes d'abord ; cinq suffisent à l'écran, le compte vient de `meta.total`.
 */
export function useDemandesQuiAttendent(avant: string) {
  return useApiQuery<PaginatedResponse<ContactLead>>(journeeQueryKeys.demandes(avant), '/api/contact-leads', {
    params: {
      fields: { property_contact_leads: CONTACT_LEAD_FIELDS, properties: ['id', 'title', 'slug'] },
      filter: { ...filtreSpatieDesDemandes('mine'), created_at_max: avant },
      include: ['property'],
      sort: ['created_at'],
      page: 1,
      per_page: 5,
    },
    staleTime: 30_000,
  });
}

/** Le compte de mes clients à relancer (TCK-2588) : `meta.total` d'une lecture d'une ligne. */
export function useRelancesACompter() {
  return useApiQuery<PaginatedResponse<{ id: number }>>(journeeQueryKeys.relances(), '/api/customers', {
    params: { fields: { customers: ['id'] }, filter: { follow_up: '1', referent: 'me' }, page: 1, per_page: 1 },
    staleTime: 60_000,
  });
}

/**
 * TCK-2596 AC2 — « Prospects » compte la liste qu'il ouvre (`/app/customers?vue=mes-clients&stage_group=active`) :
 * mes clients (référent) aux étapes vivantes. `pipeline_total` de `dashboard/me` compte autre chose — les
 * fiches AJOUTÉES par l'agent, toutes étapes, Gagné et Perdu compris (38 contre 7 sur la démo, 2026-11-14) ;
 * il n'est jamais rendu à sa place, même en repli.
 */
export function useProspectsACompter() {
  return useApiQuery<PaginatedResponse<{ id: number }>>(journeeQueryKeys.prospects(), '/api/customers', {
    params: { fields: { customers: ['id'] }, filter: { referent: 'me', stage_group: 'active' }, page: 1, per_page: 1 },
    staleTime: 60_000,
  });
}

const INVALIDER = { invalidate: relecturesDUneTache() };

/** Cocher ou décocher une tâche (`PATCH /api/tasks/{id}`). */
export function useCocherTache() {
  return useApiMutation<unknown, { id: number; faite: boolean }>(
    { path: ({ id }) => cheminApi`/api/tasks/${id}`, method: 'PATCH', body: ({ faite }) => ({ status: faite ? 'done' : 'open' }) },
    INVALIDER,
  );
}

/** Reporter une tâche : sa nouvelle échéance (`due_at`, un instant UTC). */
export function useReporterTache() {
  return useApiMutation<unknown, { id: number; echeance: string }>(
    { path: ({ id }) => cheminApi`/api/tasks/${id}`, method: 'PATCH', body: ({ echeance }) => ({ due_at: echeance }) },
    INVALIDER,
  );
}

/** TCK-2856 — les gestes nominatifs de « Journée libre » (`GET /api/dashboard/me?include=suggestions`, TCK-2855). */
export interface SuggestionsDeLaJournee {
  /** Le client à relancer qui attend depuis le plus longtemps. */
  readonly follow_up: { readonly customer: { readonly id: number; readonly full_name: string }; readonly waiting_days: number } | null;
  /** Le client qui a le plus de biens rapprochés non encore proposés, et trois d'entre eux. */
  readonly matches: {
    readonly customer: { readonly id: number; readonly first_name: string | null };
    readonly count: number;
    readonly sample: readonly { readonly id: number; readonly title: string | null; readonly neighborhood: string | null }[];
  } | null;
}

/**
 * TCK-2856 — lues seulement quand la journée est libre (`actif`) : le rapprochement coûte un COUNT par
 * fiche côté API (TCK-2855), et il n'a d'écran que celui-là. `include` est une CHAÎNE (`include=suggestions`) :
 * l'API n'inclut rien pour un tableau.
 */
export function useSuggestionsDeLaJournee(actif: boolean) {
  return useApiQuery<{ data: { suggestions?: SuggestionsDeLaJournee | null } }>(journeeQueryKeys.suggestions(), '/api/dashboard/me', {
    params: { include: 'suggestions' },
    enabled: actif,
    staleTime: 60_000,
  });
}
