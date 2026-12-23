import { apiRequest, buildQueryString } from '@/lib/api';
import type { ApiResponse, PaginatedResponse, SpatieQueryParams } from '@/types/api';
import type { Tag, TagType } from '@/types/tag';
import type { TagFormPayload } from '@/lib/schemas/tag';
import { cheminApi, requete } from '@/lib/chemin-api';
import { lireToutesLesPages, PAR_PAGE_MAX } from '@/lib/queries/toutes-les-pages';

/**
 * Tag (admin) queries — TCK-023 / TCK-066. Sparse fieldsets are mandatory
 * per CLAUDE.md; we only request the columns displayed in the admin table.
 */

export const TAG_ADMIN_FIELDS = [
  'id',
  'name',
  'slug',
  'type',
  'icon',
  'color',
  'description',
  'created_at',
] as const;

export interface TagListFilters {
  readonly type?: TagType | '';
  readonly search?: string;
}

export interface FetchTagsParams {
  readonly page?: number;
  readonly perPage?: number;
  readonly sort?: string;
  readonly filters?: TagListFilters;
}

function buildListParams({
  page,
  perPage,
  sort,
  filters,
}: FetchTagsParams): SpatieQueryParams {
  const filter: Record<string, string> = {};
  if (filters?.type) filter.type = filters.type;
  if (filters?.search) filter.search = filters.search;

  return {
    fields: { tags: TAG_ADMIN_FIELDS },
    filter,
    sort: sort ?? 'name',
    page: page ?? 1,
    per_page: perPage ?? 100,
  };
}

export async function fetchTags(
  token: string,
  params: FetchTagsParams = {},
): Promise<PaginatedResponse<Tag>> {
  const qs = buildQueryString(buildListParams(params));
  return apiRequest<PaginatedResponse<Tag>>(cheminApi`/api/tags${requete(qs)}`, { token });
}

/**
 * TCK-1749 (P171.06) — TOUTES les étiquettes, page par page : le choix des équipements d'un bien
 * et la console des étiquettes (dont le filtre par type et la recherche restent côté client) sont
 * dessinés pour la liste entière. Une page de 100 taisait la 101ᵉ.
 */
export async function fetchAllTags(
  token: string,
  params: Omit<FetchTagsParams, 'page' | 'perPage'> = {},
): Promise<PaginatedResponse<Tag>> {
  return lireToutesLesPages((page) => fetchTags(token, { ...params, page, perPage: PAR_PAGE_MAX }));
}

export async function createTag(token: string, payload: TagFormPayload): Promise<Tag> {
  const res = await apiRequest<ApiResponse<Tag>>(`/api/admin/tags`, {
    method: 'POST',
    body: payload,
    token,
  });
  return res.data;
}

export async function updateTag(
  token: string,
  tagId: number,
  payload: Partial<TagFormPayload>,
): Promise<Tag> {
  // TCK-3090 (ADR-0144 § 5) — la modification complète est `PUT admin/tags/{tag}` : `PATCH` y est le renommage.
  const res = await apiRequest<ApiResponse<Tag>>(cheminApi`/api/admin/tags/${tagId}`, {
    method: 'PUT',
    body: payload,
    token,
  });
  return res.data;
}

export async function deleteTag(token: string, tagId: number): Promise<void> {
  await apiRequest<unknown>(cheminApi`/api/admin/tags/${tagId}`, {
    method: 'DELETE',
    token,
  });
}
