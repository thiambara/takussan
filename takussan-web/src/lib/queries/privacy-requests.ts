import { ApiError } from '@/lib/api';
import { appelBff } from '@/lib/bff';
import { cheminApi } from '@/lib/chemin-api';
import type { ActiviteNommee } from '@/lib/audit-events';
import type { DataExport } from '@/types/super-admin';
import type {
  CreatePrivacyRequestPayload,
  PrivacyRequest,
  PrivacyRequestStatus,
  PrivacyRequestType,
  PrivacyRequestsResponse,
  UpdatePrivacyRequestPayload,
} from '@/types/privacy-request';

/**
 * TCK-601 (G) — le registre des demandes de droits, côté console.
 *
 * Comme tout le reste de la console, les appels passent par le BFF same-origin
 * `/api/super-admin/*` (`src/app/api/super-admin/[...path]/route.ts`), qui lit le cookie httpOnly
 * et appelle `/api/admin/privacy-requests` sur Laravel. Super-admin seul : l'API rend 403 à tout
 * autre lecteur.
 *
 * TCK-3089 — la file à échéance : `filter[due_within]` (le scope `dueWithin` de l'API, LA règle d'échéance),
 * `filter[status]` en liste (« Ouvertes »), `meta.counts` et `meta.deadline_days` ; le journal d'une demande ; le
 * rattachement d'un compte ; l'export préparé DEPUIS la demande (`privacy_request_id`).
 */

const BASE = '/api/super-admin/privacy-requests';

export interface PrivacyRequestFilters {
  /** Un statut, ou la liste des statuts (« Ouvertes » : `received,in_progress`). */
  readonly status?: PrivacyRequestStatus | readonly PrivacyRequestStatus[];
  readonly type?: PrivacyRequestType;
  /** Seulement les demandes ouvertes dont l'échéance est passée. */
  readonly overdue?: boolean;
  /** TCK-3089 — les ouvertes dont l'échéance tombe dans N jours ou est dépassée (`?echeance=7`). */
  readonly dueWithin?: number;
  readonly page?: number;
  readonly perPage?: number;
}

export const privacyRequestKeys = {
  all: ['super-admin', 'privacy-requests'] as const,
  list: (filters: PrivacyRequestFilters) => [...privacyRequestKeys.all, 'list', filters] as const,
  // TCK-3089 — le journal d'une demande.
  activity: (id: number) => [...privacyRequestKeys.all, 'activity', id] as const,
};

/** `sort=due_at` : la vue se lit d'abord par échéance, la plus proche en tête. */
export async function fetchPrivacyRequests(filters: PrivacyRequestFilters = {}): Promise<PrivacyRequestsResponse> {
  const status = Array.isArray(filters.status) ? filters.status.join(',') : (filters.status as string | undefined);
  return appelBff<PrivacyRequestsResponse>(BASE, {
    params: {
      filter: {
        status,
        type: filters.type,
        overdue: filters.overdue ? '1' : undefined,
        due_within: filters.dueWithin ? String(filters.dueWithin) : undefined,
      },
      sort: 'due_at',
      page: filters.page ?? 1,
      per_page: filters.perPage ?? 25,
    },
  });
}

export async function createPrivacyRequest(payload: CreatePrivacyRequestPayload): Promise<PrivacyRequest> {
  const json = await appelBff<{ data: PrivacyRequest }>(BASE, { method: 'POST', body: payload });
  return json.data;
}

/**
 * Mise à jour d'une demande. Avec une preuve, l'envoi est multipart (`POST` + `_method=PATCH`,
 * la seule forme sous laquelle PHP lit un fichier) ; sans, un `PATCH` JSON.
 */
export async function updatePrivacyRequest(id: number, payload: UpdatePrivacyRequestPayload): Promise<PrivacyRequest> {
  const chemin = cheminApi`/api/super-admin/privacy-requests/${id}`;
  if (payload.proof) {
    const form = new FormData();
    form.append('_method', 'PATCH');
    if (payload.status) form.append('status', payload.status);
    if (payload.response_summary !== undefined) form.append('response_summary', payload.response_summary);
    form.append('proof', payload.proof);
    return (await appelBff<{ data: PrivacyRequest }>(chemin, { method: 'POST', body: form })).data;
  }
  const body: Record<string, string | number> = {};
  if (payload.status) body.status = payload.status;
  if (payload.response_summary !== undefined) body.response_summary = payload.response_summary;
  if (payload.user_id !== undefined) body.user_id = payload.user_id;
  return (await appelBff<{ data: PrivacyRequest }>(chemin, { method: 'PATCH', body })).data;
}

/** TCK-3089 — le journal d'une demande (enregistrée, prise, export préparé, répondue), noms résolus par l'API. */
export async function fetchPrivacyRequestActivity(id: number): Promise<{ data: ActiviteNommee[] }> {
  return appelBff<{ data: ActiviteNommee[] }>(cheminApi`/api/super-admin/privacy-requests/${id}/activity`);
}

/**
 * TCK-3089 — « Préparer l'export de ses données » depuis une demande d'accès ou de portabilité : l'export se relie à
 * la demande (`privacy_request_id`), qui passera « Répondue » quand il sera prêt (TCK-3081).
 */
export async function prepareDataExportForRequest(userId: number, privacyRequestId: number): Promise<{ data: DataExport }> {
  return appelBff<{ data: DataExport }>(cheminApi`/api/super-admin/users/${userId}/data-exports`, {
    method: 'POST',
    body: { reason: 'legal_request', privacy_request_id: privacyRequestId },
  });
}

/** TCK-3089 — un compte cherché par nom, téléphone ou e-mail (jamais un identifiant saisi). */
export interface CompteTrouve {
  readonly id: number;
  readonly first_name: string | null;
  readonly last_name: string | null;
  readonly email: string | null;
  readonly phone: string | null;
  readonly who?: ReadonlyArray<{ readonly kind: string; readonly agency?: { readonly id: number; readonly name: string | null } | null; readonly level?: string | null }>;
}

export async function searchAccounts(search: string, signal?: AbortSignal): Promise<{ data: CompteTrouve[] }> {
  return appelBff<{ data: CompteTrouve[] }>('/api/super-admin-users', {
    params: {
      // `fields` inerte (`Admin\UserDetailController::index`, liste écrite à la main) : il dit ce que la recherche lit.
      fields: { users: 'id,first_name,last_name,email,phone' },
      filter: { search },
      sort: '-created_at',
      per_page: 5,
    },
    signal,
  });
}

/** Le registre complet en CSV (`text/csv`) : le fichier et le nom que l'API lui donne. */
export async function exportPrivacyRequests(): Promise<{ blob: Blob; fileName: string }> {
  const res = await fetch(`${BASE}/export`, {
    credentials: 'include',
    headers: { Accept: 'text/csv' },
  });
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new ApiError(res.status, data);
  }
  const disposition = res.headers.get('Content-Disposition') ?? '';
  const match = /filename="?([^";\n]+)"?/.exec(disposition);
  return { blob: await res.blob(), fileName: match?.[1] ?? 'registre-demandes-de-droits.csv' };
}
