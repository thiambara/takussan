'use client';

import { useApiMutation, useApiQuery } from '@/hooks/useApiQuery';
import { DUREE_URL_SIGNEE_MEDIA_MS, rafraichirAvantExpiration } from '@/lib/url-signee';
import type { ApiResponse, PaginatedResponse, SpatieQueryParams } from '@/types/api';
import type {
  Document,
  DocumentShareLink,
  DocumentType,
  DocumentableType,
  DocumentVersion,
  DocumentWithVersions,
} from '@/types/document';
import { cheminApi } from '@/lib/chemin-api';

/**
 * React Query hooks for the Document resource — TCK-062.
 *
 * The backend uses `spatie/laravel-query-builder`, so every call sends
 * sparse fieldsets + filters. The active share links are read by
 * `useShareLinks` (TCK-2656, lot 3).
 */

/**
 * Sparse fieldset for the documents list.
 *
 * IMPORTANT: these MUST be actual columns on the `documents` table. Virtual
 * attributes produced by the backend `DocumentResource` (e.g. `file_url`,
 * `file_name`, `file_size`, `mime_type` — all resolved from the Spatie
 * medialibrary collection) are NOT listed in `Document::$queryFields`, so
 * requesting them via `fields[documents]=...` would trigger
 * `InvalidFieldQuery` (HTTP 400). The resource hydrates those extras on every
 * response regardless of the selected columns.
 */
export const DOCUMENT_LIST_FIELDS = [
  'id',
  'name',
  'type',
  'description',
  'documentable_type',
  'documentable_id',
  'is_verified',
  'expiry_date',
  'uploaded_by',
  // Vérification de 416274da0 (TCK-2759, r1) — la pastille « Interne » et la bascule de la bibliothèque
  // lisent `is_internal` : absent des `fields`, tout document revenait visible.
  'is_internal',
  'created_at',
] as const;

export type UseDocumentsParams = {
  readonly documentable_type?: DocumentableType;
  readonly documentable_id?: number;
  /**
   * TCK-2841 (ADR-0099, amendement du 2026-11-14) — le bien ET ses baux hors brouillon, passés compris,
   * chaque pièce jugée par la lecture de sa cible ; une ligne de bail porte `lease`.
   */
  readonly property_with_leases?: number;
  readonly type?: DocumentType;
  readonly search?: string;
  readonly is_verified?: boolean;
  readonly page?: number;
  readonly per_page?: number;
  /** `false` : la requête ne part pas (TCK-2639 — un bail qui ne se lit pas n'a pas de pièces à lister). */
  readonly enabled?: boolean;
};

export const documentsQueryKeys = {
  all: ['documents'] as const,
  list: (params: UseDocumentsParams) => ['documents', 'list', params] as const,
  detail: (id: number | null | undefined) => ['documents', 'detail', id] as const,
};

/**
 * P199.03 (TCK-2165) — la liste rend, à côté de sa pagination, le compte par type de TOUTE la
 * liste filtrée : l'écran groupe par type une page triée par date.
 */
export type DocumentsListResponse = PaginatedResponse<Document> & {
  meta: PaginatedResponse<Document>['meta'] & { counts?: Partial<Record<DocumentType, number>> };
};

export function useDocuments(params: UseDocumentsParams = {}) {
  const filter: Record<string, string | number | boolean> = {};
  if (params.documentable_type) filter.documentable_type = params.documentable_type;
  if (params.documentable_id) filter.documentable_id = params.documentable_id;
  if (params.property_with_leases) filter.property_with_leases = params.property_with_leases;
  if (params.type) filter.type = params.type;
  if (params.search) filter.search = params.search;
  if (params.is_verified !== undefined) filter.is_verified = params.is_verified;

  const spatieParams: SpatieQueryParams = {
    fields: { documents: DOCUMENT_LIST_FIELDS },
    filter,
    sort: '-created_at',
    page: params.page ?? 1,
    per_page: params.per_page ?? 20,
  };

  const { enabled, ...cle } = params;
  return useApiQuery<DocumentsListResponse>(
    documentsQueryKeys.list(cle),
    '/api/documents',
    // TCK-1024 — `file_url` est une URL signée de 30 min.
    { params: spatieParams, enabled: enabled ?? true, ...rafraichirAvantExpiration(DUREE_URL_SIGNEE_MEDIA_MS) },
  );
}

/**
 * TCK-2639 (ADR-0099 § 3) — une entrée GÉNÉRÉE par la plateforme (contrat, état des lieux, quittance…),
 * listée depuis sa source par `GET /api/documents/generated?target=` et téléchargée par son endpoint
 * (`download_path`, sous sa propre autorisation). Jamais un `Document` : ni versions, ni partage.
 */
export interface DocumentGenere {
  readonly kind: 'generated';
  /** `lease_contract`, `inventory_move_in`, `inventory_move_out`, `receipt_rent`… */
  readonly category: string;
  readonly title: string | null;
  readonly date: string | null;
  readonly download_path: string;
}

/** La cible d'une lecture des documents générés : un bien (lui et tous ses baux) ou un bail. */
export type CibleDesDocumentsGeneres = { readonly type: 'property' | 'lease'; readonly id: number };

export function useDocumentsGeneres(cible: CibleDesDocumentsGeneres | null) {
  return useApiQuery<{ data: DocumentGenere[] }>(
    ['documents', 'generated', cible?.type ?? null, cible?.id ?? null],
    '/api/documents/generated',
    {
      params: { extra: { target: cible ? `${cible.type}:${cible.id}` : undefined } },
      enabled: cible !== null && cible.id > 0,
    },
  );
}

export type UploadDocumentPayload = {
  readonly file: File;
  readonly name: string;
  readonly type: DocumentType;
  readonly documentable_type: DocumentableType;
  readonly documentable_id: number;
  readonly description?: string;
  readonly expiry_date?: string;
  /** TCK-2759 — sur une fiche client, par le personnel : `true` garde la pièce pour l'agence. */
  readonly is_internal?: boolean;
};

export function useUploadDocument() {
  return useApiMutation<ApiResponse<Document>, UploadDocumentPayload>(
    {
      path: '/api/documents',
      method: 'POST',
      formData: true,
      body: (variables) => {
        const form = new FormData();
        form.append('file', variables.file);
        form.append('name', variables.name);
        form.append('type', variables.type);
        form.append('documentable_type', variables.documentable_type);
        form.append('documentable_id', String(variables.documentable_id));
        if (variables.description) form.append('description', variables.description);
        if (variables.expiry_date) form.append('expiry_date', variables.expiry_date);
        // TCK-2759 — `1`/`0`, que la règle `boolean` de Laravel accepte (`true`/`false` en texte, non).
        if (variables.is_internal !== undefined) form.append('is_internal', variables.is_internal ? '1' : '0');
        return form;
      },
    },
    // TCK-4097 (ADR-0072) — rejoué après une réponse perdue, le même envoi ne range qu'une pièce.
    { idempotence: true, invalidate: [['documents']] },
  );
}

/**
 * TCK-2759 (ADR-0099, amendement du 2026-11-12) — garder pour l'agence, ou rendre visible au client, un
 * document de fiche client : `PATCH /api/documents/{id}/visibility`.
 */
export function useSetDocumentVisibility() {
  return useApiMutation<ApiResponse<Document>, { id: number; is_internal: boolean }>(
    {
      path: ({ id }) => cheminApi`/api/documents/${id}/visibility`,
      method: 'PATCH',
      body: ({ is_internal }) => ({ is_internal }),
    },
    {
      // L'interrupteur montre la lecture : il reviendrait à l'ancien réglage.
      attendreLaRelecture: true,
      invalidate: [['documents']],
    },
  );
}

export function useDeleteDocument() {
  return useApiMutation<void, { id: number }>(
    {
      path: ({ id }) => cheminApi`/api/documents/${id}`,
      method: 'DELETE',
      body: () => undefined,
    },
    {
      invalidate: [['documents']],
      retirer: ({ variables: { id } }) => [
        { cle: ['documents', 'list'], estElle: (d: Document) => d.id === id },
        { cle: ['documents', 'coffre', 'recherche'], estElle: (e: { readonly document_id: number | null }) => e.document_id === id },
        { cle: ['documents', 'coffre'], dans: ['folders', 'entries'], estElle: (e: { readonly document_id: number | null }) => e.document_id === id },
      ],
    },
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Share links — TCK-062
// ─────────────────────────────────────────────────────────────────────────────

export type CreateShareLinkPayload = {
  readonly document_id: number;
  readonly expires_at?: string;
  readonly max_downloads?: number;
  readonly password?: string;
};

/**
 * TCK-2656 (lot 3) — les liens ACTIFS d'un document (`GET /api/documents/{id}/share-links` : ni
 * révoqués, ni expirés, ni épuisés), lus par la fiche. L'API la garde par `DocumentPolicy::share` :
 * l'appelant ne la demande qu'avec `abilities.share`, sans quoi c'est un 403 certain.
 */
export const shareLinksQueryKeys = {
  list: (documentId: number | null | undefined) => ['documents', 'share-links', documentId] as const,
};

export function useShareLinks(documentId: number | null | undefined, enabled = true) {
  return useApiQuery<ApiResponse<DocumentShareLink[]>>(
    shareLinksQueryKeys.list(documentId),
    cheminApi`/api/documents/${documentId ?? 0}/share-links`,
    { enabled: enabled && Boolean(documentId) },
  );
}

export function useCreateShareLink() {
  return useApiMutation<ApiResponse<DocumentShareLink>, CreateShareLinkPayload>(
    {
      path: ({ document_id }) => cheminApi`/api/documents/${document_id}/share`,
      method: 'POST',
      body: ({ expires_at, max_downloads, password }) => ({
        expires_at,
        max_downloads,
        password,
      }),
    },
    // TCK-2656 (lot 3) — la liste des liens actifs de la fiche se relit.
    { invalidate: [['documents', 'share-links']] },
  );
}

export function useRevokeShareLink() {
  return useApiMutation<void, { document_id: number; link_id: number }>(
    {
      path: ({ document_id, link_id }) =>
        cheminApi`/api/documents/${document_id}/share/${link_id}`,
      method: 'DELETE',
      body: () => undefined,
    },
    {
      invalidate: [['documents', 'share-links']],
      retirer: ({ variables }) => [{ cle: shareLinksQueryKeys.list(variables.document_id), estElle: (l: DocumentShareLink) => l.id === variables.link_id }],
    },
  );
}

/**
 * MIME types offered by the document file pickers (upload and new version).
 * Mirrors `AcceptedUploads::DOCUMENT_MIMETYPES` (takussan-api), minus
 * `application/csv`, which `finfo` may read but no browser announces.
 * Kept in sync by `accept-des-televersements.parity.tck-1888.test.tsx`.
 */
export const DOCUMENT_MIME_ACCEPT = [
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/heic',
  'image/heif',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/plain',
  'text/csv',
].join(',');

export const DOCUMENT_MAX_SIZE_BYTES = 10 * 1024 * 1024;

// ─────────────────────────────────────────────────────────────────────────────
// Document versions — TCK-097
// ─────────────────────────────────────────────────────────────────────────────

export const documentVersionsQueryKeys = {
  list: (documentId: number | null | undefined) =>
    ['documents', 'versions', documentId] as const,
  detail: (documentId: number | null | undefined) =>
    ['documents', 'detail-with-versions', documentId] as const,
};

/**
 * Fetch a document with its full version list (include=versions).
 * TCK-3150 (P260.08) — `file_url` est une URL signée de 30 min, que « Télécharger » et l'aperçu ouvrent.
 */
export function useDocumentWithVersions(id: number | null | undefined) {
  return useApiQuery<ApiResponse<DocumentWithVersions>>(
    documentVersionsQueryKeys.detail(id),
    cheminApi`/api/documents/${id ?? 0}`,
    {
      params: { include: 'versions' },
      enabled: Boolean(id),
      ...rafraichirAvantExpiration(DUREE_URL_SIGNEE_MEDIA_MS),
    },
  );
}

/**
 * List all versions for a document (ordered latest-first by the backend).
 */
export function useDocumentVersions(documentId: number | null | undefined) {
  return useApiQuery<ApiResponse<DocumentVersion[]>>(
    documentVersionsQueryKeys.list(documentId),
    cheminApi`/api/documents/${documentId ?? 0}/versions`,
    // TCK-1024 — `url` est une URL signée de 30 min.
    { enabled: Boolean(documentId), ...rafraichirAvantExpiration(DUREE_URL_SIGNEE_MEDIA_MS) },
  );
}

export type UploadVersionPayload = {
  readonly document_id: number;
  readonly file: File;
  readonly comment?: string;
  /**
   * TCK-2656 (lot 3) — l'échéance du NOUVEAU fichier (`AAAA-MM-JJ`). L'API la pose telle quelle :
   * absente, l'échéance du document se vide (TCK-2300, `DocumentVersionService::uploadVersion`).
   */
  readonly expiry_date?: string;
};

export function useUploadDocumentVersion() {
  return useApiMutation<ApiResponse<DocumentVersion>, UploadVersionPayload>(
    {
      path: ({ document_id }) => cheminApi`/api/documents/${document_id}/versions`,
      method: 'POST',
      formData: true,
      body: (variables) => {
        const form = new FormData();
        form.append('file', variables.file);
        if (variables.comment) form.append('comment', variables.comment);
        if (variables.expiry_date) form.append('expiry_date', variables.expiry_date);
        return form;
      },
    },
    {
      invalidate: [['documents']],
    },
  );
}

export type RestoreVersionPayload = {
  readonly document_id: number;
  readonly version_id: number;
};

export function useRestoreDocumentVersion() {
  return useApiMutation<ApiResponse<DocumentVersion>, RestoreVersionPayload>(
    {
      path: ({ document_id, version_id }) =>
        cheminApi`/api/documents/${document_id}/versions/${version_id}/restore`,
      method: 'POST',
      body: () => ({}),
    },
    {
      invalidate: [['documents']],
    },
  );
}

