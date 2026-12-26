import { apiRequest, buildQueryString } from '@/lib/api';
import type { ApiResponse, PaginatedResponse } from '@/types/api';
import type {
  AgencyStaffMember,
  AgentTask,
  TaskDue,
  TaskableOption,
  AgentAbsence,
  BulkResult,
  CalendarFeedState,
  CustomerLinkedRecord,
  MatchingCustomer,
  MatchingProperty,
  MemberPortfolio,
  OpenInvitationsChoice,
  PortfolioCategory,
} from '@/types/agent-crm';
import { cheminApi } from '@/lib/chemin-api';
import { nomAffichable } from '@/lib/identite';
import { clientsKeys } from '@/lib/queries/cles-des-familles';
import { lireToutesLesPages, PAR_PAGE_MAX } from '@/lib/queries/toutes-les-pages';

/**
 * TCK-591 — requêtes du CRM de l'agent. Module sans directive : appelable depuis un composant
 * client comme depuis une action serveur (cf. le piège Next 16 de `takussan-web/CLAUDE.md`).
 *
 * Toutes passent par `apiRequest`, donc l'appelant écrit `/api`.
 */

export const AGENT_CRM_QUERY_KEY = {
  activity: (customerId: number) => [...clientsKeys.crm(customerId), 'activity'] as const,
  matchingProperties: (customerId: number) => [...clientsKeys.crm(customerId), 'matching-properties'] as const,
  matchingCustomers: (propertyId: number) => ['agent-crm', 'property', propertyId, 'matching-customers'] as const,
  tasks: (due: string, assignedToMe = false) => ['agent-crm', 'tasks', due, assignedToMe ? 'mine' : 'all'] as const,
  taskables: (type: string, search: string) => ['agent-crm', 'taskables', type, search] as const,
  calendarFeed: () => ['agent-crm', 'calendar-feed'] as const,
  portfolio: (agencyId: number, userId: number) => ['agent-crm', 'agency', agencyId, 'portfolio', userId] as const,
  absences: (agencyId: number) => ['agent-crm', 'agency', agencyId, 'absences'] as const,
  linked: (customerId: number, kind: LinkedKind) => [...clientsKeys.crm(customerId), 'linked', kind] as const,
  staff: (agencyId: number) => ['agent-crm', 'agency', agencyId, 'staff'] as const,
  lecteursDeLaFiche: (agencyId: number, customerId: number) => ['agent-crm', 'agency', agencyId, 'lecteurs', customerId] as const,
};

export type LinkedKind = 'visits' | 'bookings' | 'leases';

interface LinkedRow {
  id: number;
  status?: string | null;
  scheduled_at?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  reference_number?: string | null;
  property?: { id: number; title: string } | null;
}

/**
 * TCK-591 §4 — ce que la fiche client relie : ses visites, ses réservations, ses baux (le client y
 * est locataire). Chaque liste reste bornée par la règle de lecture de son propre index.
 */
export async function fetchCustomerLinked(
  token: string,
  customerId: number,
  kind: LinkedKind,
): Promise<CustomerLinkedRecord[]> {
  const spec = {
    visits: {
      path: '/api/property-visits',
      table: 'property_visits',
      filter: { customer_id: customerId },
      cols: ['id', 'property_id', 'status', 'scheduled_at'],
      sort: '-scheduled_at',
    },
    bookings: {
      path: '/api/bookings',
      table: 'bookings',
      filter: { customer_id: customerId },
      cols: ['id', 'property_id', 'reference_number', 'status', 'start_date', 'end_date'],
      sort: '-start_date',
    },
    leases: {
      path: '/api/leases',
      table: 'leases',
      filter: { tenant_id: customerId },
      cols: ['id', 'property_id', 'reference_number', 'status', 'start_date', 'end_date'],
      sort: '-start_date',
    },
  }[kind];
  // TCK-1747 (P171.05) — toutes les pages : une page de 20 taisait la 21ᵉ visite, réservation ou bail.
  const res = await lireToutesLesPages((page) =>
    apiRequest<PaginatedResponse<LinkedRow>>(
      `${spec.path}?${buildQueryString({
        filter: spec.filter,
        include: ['property'],
        fields: { [spec.table]: spec.cols, properties: ['id', 'title'] },
        sort: spec.sort,
        page,
        per_page: PAR_PAGE_MAX,
      })}`,
      { token },
    ),
  );
  return res.data.map((row) => ({
    id: row.id,
    status: row.status ?? null,
    date: row.scheduled_at ?? row.start_date ?? null,
    end_date: row.end_date ?? null,
    reference_number: row.reference_number ?? null,
    property: row.property ? { id: row.property.id, title: row.property.title } : null,
  }));
}

/**
 * Les agents de l'agence (liste réservée à l'administration : un 403 laisse « me désigner » seul).
 * `assignable` ne garde que les cibles que l'API accepte : ni compte bloqué, ni profil suspendu, ni
 * bailleur agent dans une autre agence (P88.03, TCK-1096). TCK-3701 — `customerId` : chacun dit s'il lit cette fiche.
 */
export async function fetchAgencyAgents(token: string, agencyId: number, customerId?: number): Promise<AgencyStaffMember[]> {
  const qs = buildQueryString({
    filter: { role: 'agent', assignable: 1 },
    fields: { users: ['id', 'first_name', 'last_name'] },
    per_page: 100,
    extra: customerId === undefined ? undefined : { reads_customer: customerId },
  });
  const res = await apiRequest<PaginatedResponse<{ id: number; first_name: string | null; last_name: string | null; reads_customer?: boolean }>>(
    cheminApi`/api/agencies/${agencyId}/members?${qs}`,
    { token },
  );
  // P220.05 — ni e-mail ni numéro demandés ici : un agent sans nom retombe sur `#<id>`.
  return res.data.map((u) => ({ id: u.id, name: nomAffichable(u), ...(u.reads_customer === undefined ? {} : { readsCustomer: u.reads_customer }) }));
}

export async function setCustomerPrimaryContact(token: string, customerId: number, userId: number): Promise<void> {
  await apiRequest<unknown>(cheminApi`/api/customers/${customerId}/primary-contact`, {
    method: 'POST',
    body: { user_id: userId },
    token,
  });
}

export async function fetchMatchingProperties(
  token: string,
  customerId: number,
): Promise<PaginatedResponse<MatchingProperty>> {
  return apiRequest<PaginatedResponse<MatchingProperty>>(
    cheminApi`/api/customers/${customerId}/matching-properties?per_page=20`,
    { token },
  );
}

export async function fetchMatchingCustomers(
  token: string,
  propertyId: number,
): Promise<PaginatedResponse<MatchingCustomer>> {
  return apiRequest<PaginatedResponse<MatchingCustomer>>(
    cheminApi`/api/properties/${propertyId}/matching-customers?per_page=20`,
    { token },
  );
}

export async function fetchCalendarFeed(token: string): Promise<CalendarFeedState> {
  const res = await apiRequest<ApiResponse<CalendarFeedState>>('/api/me/calendar-feed', { token });
  return res.data;
}

export async function issueCalendarFeed(token: string): Promise<CalendarFeedState> {
  const res = await apiRequest<ApiResponse<CalendarFeedState>>('/api/me/calendar-feed', {
    method: 'POST',
    token,
  });
  return res.data;
}

export async function revokeCalendarFeed(token: string): Promise<void> {
  await apiRequest<unknown>('/api/me/calendar-feed', { method: 'DELETE', token });
}

export async function bulkPropertyVisibility(token: string, propertyIds: number[], activeProfileId?: string | null): Promise<BulkResult> {
  return apiRequest<BulkResult>('/api/properties/bulk-visibility', {
    method: 'POST',
    body: { property_ids: propertyIds, visibility: 'private' },
    token,
    activeProfileId,
  });
}

/**
 * TCK-603 — changer l'agent responsable d'un lot : la cible devient le collaborateur `agent`
 * principal de chaque bien, jamais son propriétaire (ADR-0036). `unchanged` : la cible l'était déjà.
 */
export async function bulkPropertyAssign(token: string, propertyIds: number[], userId: number, activeProfileId?: string | null): Promise<BulkResult> {
  return apiRequest<BulkResult>('/api/properties/bulk-assign', {
    method: 'POST',
    body: { property_ids: propertyIds, user_id: userId },
    token,
    activeProfileId,
  });
}

/** `bulk-archive` (TCK-074) rend `archived` / `archived_ids` : ramené ici à la forme commune. */
export async function bulkPropertyArchive(token: string, propertyIds: number[], activeProfileId?: string | null): Promise<BulkResult> {
  const res = await apiRequest<{ archived: number; archived_ids: number[]; failed: BulkResult['failed'] }>(
    '/api/properties/bulk-archive',
    { method: 'POST', body: { property_ids: propertyIds }, token, activeProfileId },
  );
  return { updated: res.archived, updated_ids: res.archived_ids, failed: res.failed };
}

export async function fetchMemberPortfolio(
  token: string,
  agencyId: number,
  userId: number,
): Promise<MemberPortfolio> {
  const res = await apiRequest<ApiResponse<MemberPortfolio>>(
    cheminApi`/api/agencies/${agencyId}/members/${userId}/portfolio`,
    { token },
  );
  return res.data;
}

export interface HandoverPayload {
  successor_id?: number | null;
  successors?: Partial<Record<PortfolioCategory, number>>;
  leave_unassigned?: boolean;
  remove_after?: boolean;
  /** P275.06 (TCK-3339) — absent, ses invitations d'équipe restent bloquées. */
  open_invitations?: OpenInvitationsChoice;
  /** P275.07 (TCK-3341) — absent, ses liens de partage restent ouverts. */
  revoke_share_links?: boolean;
}

/**
 * Le bilan de la passation. `leases` (TCK-616 AC6) : les baux des biens saisis transmis — les
 * brouillons passés au repreneur (compte), les autres restés au nom du partant (identifiants, à revoir).
 */
export interface HandoverResult {
  moved: Record<string, number>;
  unassigned: Record<string, number>;
  removed: boolean;
  leases: { moved: number; to_review: number[] };
}

export async function handOverPortfolio(
  token: string,
  agencyId: number,
  userId: number,
  payload: HandoverPayload,
): Promise<HandoverResult> {
  const res = await apiRequest<ApiResponse<HandoverResult>>(
    cheminApi`/api/agencies/${agencyId}/members/${userId}/handover`,
    { method: 'POST', body: payload, token },
  );
  return res.data;
}

export async function fetchAbsences(token: string, agencyId: number): Promise<AgentAbsence[]> {
  const res = await apiRequest<PaginatedResponse<AgentAbsence>>(
    cheminApi`/api/agencies/${agencyId}/absences?current=1&per_page=50`,
    { token },
  );
  return res.data;
}

export async function declareAbsence(
  token: string,
  agencyId: number,
  payload: {
    user_id: number;
    substitute_id: number;
    starts_at?: string | null;
    ends_at: string;
    reason?: string | null;
    /** TCK-2666 — le remplaçant peut agir à sa place : une délégation liée, sur la même période. */
    substitute_can_act?: boolean;
  },
): Promise<AgentAbsence> {
  const res = await apiRequest<ApiResponse<AgentAbsence>>(cheminApi`/api/agencies/${agencyId}/absences`, {
    method: 'POST',
    body: payload,
    token,
  });
  return res.data;
}

/**
 * TCK-2668 — modifier une absence en cours ou à venir (`PATCH`, TCK-2666). L'appelant n'envoie QUE
 * les champs changés : la seule présence de `starts_at`, `ends_at`, `substitute_id` ou
 * `substitute_can_act` fait juger le droit de déléguer (`UpdateAgentAbsenceRequest::touchesGrant`).
 */
export async function updateAbsence(
  token: string,
  agencyId: number,
  absenceId: number,
  payload: Partial<{ starts_at: string | null; ends_at: string; substitute_id: number; substitute_can_act: boolean; reason: string | null }>,
): Promise<AgentAbsence> {
  const res = await apiRequest<ApiResponse<AgentAbsence>>(cheminApi`/api/agencies/${agencyId}/absences/${absenceId}`, {
    method: 'PATCH',
    body: payload,
    token,
  });
  return res.data;
}

export async function revokeAbsence(token: string, agencyId: number, absenceId: number): Promise<void> {
  await apiRequest<unknown>(cheminApi`/api/agencies/${agencyId}/absences/${absenceId}`, { method: 'DELETE', token });
}

/**
 * Les filtres d'échéance de « Mes tâches ». Ici et non dans le composant client : la page serveur
 * les lit aussi, et une valeur importée d'un module `'use client'` n'y est qu'une référence.
 */
export const TASK_DUE_FILTERS: readonly TaskDue[] = ['overdue', 'today', 'upcoming', 'none'];

/**
 * TCK-591 §3 — « Mes tâches » : les tâches que je porte ou que j'ai créées (plus celles d'un
 * collègue que je remplace), filtrées par échéance CÔTÉ SERVEUR (`filter[due]`, fuseau de Dakar).
 * TCK-1733 (P167.04) — `assignedToMe` borne aux tâches qui me sont assignées dans l'agence active
 * (`filter[assigned_to]=me`), la portée que compte la tuile « Tâches du jour ».
 */
export async function fetchMyTasks(
  token: string,
  due: TaskDue | null,
  page = 1,
  assignedToMe = false,
): Promise<PaginatedResponse<AgentTask>> {
  const filter = { ...(due ? { due } : {}), ...(assignedToMe ? { assigned_to: 'me' } : {}) };
  const qs = buildQueryString({
    ...(Object.keys(filter).length > 0 ? { filter } : {}),
    sort: due === 'overdue' || due === 'today' || due === 'upcoming' ? 'due_at' : '-created_at',
    page,
    per_page: 30,
  });
  return apiRequest<PaginatedResponse<AgentTask>>(cheminApi`/api/tasks?${qs}`, { token });
}

/** Le modèle Laravel attendu par `StoreTaskRequest::TASKABLE_TYPES`. */
const TASKABLE_CLASS = { customer: 'App\\Models\\Customer', property: 'App\\Models\\Property' } as const;

export async function createTask(
  token: string,
  payload: { title: string; due_at?: string; taskable: { type: 'customer' | 'property'; id: number } },
): Promise<AgentTask> {
  const res = await apiRequest<ApiResponse<AgentTask>>('/api/tasks', {
    method: 'POST',
    body: {
      title: payload.title,
      ...(payload.due_at ? { due_at: payload.due_at } : {}),
      taskable_type: TASKABLE_CLASS[payload.taskable.type],
      taskable_id: payload.taskable.id,
    },
    token,
  });
  return res.data;
}

export async function setTaskDone(token: string, taskId: number, done: boolean): Promise<void> {
  await apiRequest<unknown>(cheminApi`/api/tasks/${taskId}`, {
    method: 'PATCH',
    body: { status: done ? 'done' : 'open' },
    token,
  });
}

/** Recherche d'un client ou d'un bien à qui rattacher une tâche (huit résultats, colonnes minimales). */
export async function searchTaskables(
  token: string,
  type: 'customer' | 'property',
  search: string,
): Promise<TaskableOption[]> {
  if (type === 'customer') {
    const qs = buildQueryString({
      filter: { search },
      fields: { customers: ['id', 'first_name', 'last_name'] },
      per_page: 8,
    });
    const res = await apiRequest<PaginatedResponse<{ id: number; first_name: string; last_name: string }>>(
      cheminApi`/api/customers?${qs}`,
      { token },
    );
    return res.data.map((c) => ({ id: c.id, label: nomAffichable(c) }));
  }
  const qs = buildQueryString({ filter: { search }, fields: { properties: ['id', 'title'] }, per_page: 8 });
  const res = await apiRequest<PaginatedResponse<{ id: number; title: string }>>(cheminApi`/api/properties?${qs}`, { token });
  return res.data.map((p) => ({ id: p.id, label: p.title }));
}

/**
 * TCK-591 §8 — retirer un membre en ASSUMANT de laisser son portefeuille en place
 * (`leave_unassigned`) : sans ce drapeau, un portefeuille non vide rend 422 `agency_member.portfolio_not_empty`.
 */
export async function removeMember(
  token: string,
  agencyId: number,
  userId: number,
  payload: Pick<HandoverPayload, 'leave_unassigned' | 'open_invitations' | 'revoke_share_links'>,
): Promise<void> {
  await apiRequest<unknown>(cheminApi`/api/agencies/${agencyId}/members/${userId}`, {
    method: 'DELETE',
    body: payload,
    token,
  });
}
