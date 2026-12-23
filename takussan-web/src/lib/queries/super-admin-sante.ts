import { appelBff } from '@/lib/bff';
import { cheminApi } from '@/lib/chemin-api';
import { CLE_SANTE_DE_LA_PLATEFORME, fetchSanteDeLaCoque } from '@/lib/queries/super-admin-coque';
import type {
  FailedJobDetailResponse,
  FailedJobGroupsResponse,
  FailedJobsResponse,
  PlatformHealthResponse,
  SchedulerResponse,
} from '@/types/super-admin';

/**
 * TCK-3072 — les lectures de la page Santé (État · Tâches en échec · Planificateur), et leurs options de requête.
 *
 * Une seule FABRIQUE de clés : la page, ses onglets (compteur, point) et la coque lisent la même chose sous la même
 * clé, donc une seule requête quand ils sont montés ensemble. La santé garde la clé de la coque
 * (`CLE_SANTE_DE_LA_PLATEFORME`, TCK-3036) : le point de la colonne et le verdict de la page ne divergent jamais.
 *
 * Les cadences sont celles de l'inventaire « à garder » de l'audit 13 : 30 s pour l'État et le Planificateur, 60 s
 * pour les tâches en échec (une table qu'on lit ne se réordonne pas sous le curseur, TCK-365).
 */
export const RELECTURE_DE_L_ETAT_MS = 30_000;
export const RELECTURE_DU_PLANIFICATEUR_MS = 30_000;
export const RELECTURE_DES_ECHECS_MS = 60_000;

export const clesDeLaSante = {
  etat: () => CLE_SANTE_DE_LA_PLATEFORME,
  groupes: (file: string | null) => ['super-admin', 'failed-jobs', 'groups', file ?? 'toutes'] as const,
  liste: (page: number, file: string | null) => ['super-admin', 'failed-jobs', 'list', page, file ?? 'toutes'] as const,
  detail: (id: number) => ['super-admin', 'failed-job', id] as const,
  planificateur: () => ['super-admin', 'scheduler'] as const,
  /** Le préfixe de tout ce qui lit les tâches en échec : un rejeu ou une suppression l'invalide. */
  echecs: () => ['super-admin', 'failed-jobs'] as const,
};

export function fetchEtatDeLaSante(): Promise<PlatformHealthResponse> {
  return fetchSanteDeLaCoque();
}

/** `POST admin/health/refresh` (super_admin) : relance les sondes et rend l'instantané neuf ; 429 `health.refresh_throttled`. */
export function relancerLesSondes(): Promise<PlatformHealthResponse> {
  return appelBff<PlatformHealthResponse>('/api/super-admin/health/refresh', { method: 'POST' });
}

/** `GET admin/jobs/failed/groups` : les échecs groupés par type ; `filter[queue]` comme la liste. */
export function fetchGroupesDEchecs(file: string | null = null): Promise<FailedJobGroupsResponse> {
  return appelBff<FailedJobGroupsResponse>('/api/super-admin/jobs/failed/groups', {
    params: file ? { filter: { queue: file } } : undefined,
  });
}

/** `GET admin/jobs/failed` : la liste à plat, paginée (payload et exception tronqués à 1024 caractères). */
export function fetchEchecsAPlat(page: number, file: string | null = null, parPage = 20): Promise<FailedJobsResponse> {
  return appelBff<FailedJobsResponse>('/api/super-admin/jobs/failed', {
    params: { page, per_page: parPage, ...(file ? { filter: { queue: file } } : {}) },
  });
}

/** Le détail d'un échec, payload et exception ENTIERS — chargé à l'ouverture seulement (TCK-365). */
export function fetchDetailDEchec(id: number): Promise<FailedJobDetailResponse> {
  return appelBff<FailedJobDetailResponse>(cheminApi`/api/super-admin/jobs/failed/${id}`);
}

export function fetchPlanificateur(): Promise<SchedulerResponse> {
  return appelBff<SchedulerResponse>('/api/super-admin/scheduler');
}

/** Les options de chaque lecture — la page et ses onglets les partagent (AC9 les éprouve). */
export const optionsDeLaSante = {
  etat: (enabled = true) => ({
    queryKey: clesDeLaSante.etat(),
    queryFn: fetchEtatDeLaSante,
    refetchInterval: RELECTURE_DE_L_ETAT_MS,
    enabled,
  }),
  groupes: (file: string | null, enabled = true) => ({
    queryKey: clesDeLaSante.groupes(file),
    queryFn: () => fetchGroupesDEchecs(file),
    refetchInterval: RELECTURE_DES_ECHECS_MS,
    enabled,
  }),
  liste: (page: number, file: string | null, enabled = true) => ({
    queryKey: clesDeLaSante.liste(page, file),
    queryFn: () => fetchEchecsAPlat(page, file),
    refetchInterval: RELECTURE_DES_ECHECS_MS,
    enabled,
  }),
  detail: (id: number | null) => ({
    queryKey: clesDeLaSante.detail(id ?? 0),
    queryFn: () => fetchDetailDEchec(id as number),
    enabled: id !== null,
  }),
  planificateur: (enabled = true) => ({
    queryKey: clesDeLaSante.planificateur(),
    queryFn: fetchPlanificateur,
    refetchInterval: RELECTURE_DU_PLANIFICATEUR_MS,
    enabled,
  }),
};
