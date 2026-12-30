'use client';

import { useQuery } from '@tanstack/react-query';
import { useLocale } from 'next-intl';
import { useApiMutation, useApiQuery } from '@/hooks/useApiQuery';
import { useAuth } from '@/context/AuthContext';
import { apiRequest, buildQueryString, type ApiError } from '@/lib/api';
import type { ApiResponse, PaginatedResponse, SpatieQueryParams } from '@/types/api';
import type { PropertyListItem } from '@/types/property';
import { cheminApi, requete } from '@/lib/chemin-api';
import { lireToutesLesPages, PAR_PAGE_MAX } from './toutes-les-pages';

export type ReviewStatus = 'pending' | 'approved' | 'reported' | 'rejected';

export type Review = {
  id: number;
  reviewable_type: string;
  reviewable_id: number;
  target?: {
    type: 'property' | 'agency' | 'user' | 'service_provider';
    id: number;
    title: string;
    slug: string | null;
    subtitle: string | null;
    /** TCK-4064 — sur « mes avis publiés » ; faux : la page publique du bien ne s'ouvre pas. */
    has_public_page?: boolean;
  } | null;
  author_id: number;
  author: {
    id: number | null;
    /** TCK-1781 — nul pour un auteur effacé ou sans nom : le front écrit le repli. */
    name: string | null;
    avatar_url: string | null;
  };
  rating: number;
  title: string | null;
  content: string | null;
  is_approved: boolean;
  status: ReviewStatus | null;
  /**
   * TCK-2722 — absent pour qui ne modère pas l'avis (`viewReports`) : l'auteur et le public ne lisent
   * pas le nombre de signalements. La file de modération lit le sien par `reviews-moderation.ts`.
   */
  reported_count?: number;
  reply_content: string | null;
  replied_at: string | null;
  created_at: string | null;
  /** verif-597 m1 — jugés par les policies de l'API ; absents sur une lecture anonyme. */
  can_reply?: boolean;
  can_moderate?: boolean;
};

export type OwnerReviewProperty = Pick<
  PropertyListItem,
  'id' | 'reference_number' | 'title' | 'slug' | 'status' | 'visibility' | 'created_at'
>;

export function useOwnerReviewProperties() {
  const spatieParams: SpatieQueryParams = {
    fields: {
      properties: [
        'id',
        'reference_number',
        'title',
        'slug',
        'status',
        'visibility',
        'created_at',
      ],
    },
    sort: ['title'],
    per_page: 100,
  };

  return useApiQuery<PaginatedResponse<OwnerReviewProperty>>(
    ['owner-reviews', 'properties'],
    '/api/properties',
    { params: spatieParams },
  );
}

/**
 * TCK-1373 (P135.05) — TOUS les avis rédigés, page par page : « Mes avis » n'a pas de pagination,
 * et une page de 50 laissait les plus anciens hors de l'écran.
 */
export function useAuthoredReviews() {
  const locale = useLocale();
  const { token } = useAuth();
  const spatieParams: SpatieQueryParams = {
    filter: { author_id: 'me' },
    sort: '-created_at',
  };

  return useQuery<PaginatedResponse<Review>, ApiError>({
    queryKey: ['profile-reviews', 'authored'],
    queryFn: ({ signal }) =>
      lireToutesLesPages((page) =>
        apiRequest<PaginatedResponse<Review>>(
          cheminApi`/api/reviews${requete(buildQueryString({ ...spatieParams, page, per_page: PAR_PAGE_MAX }))}`,
          { token: token ?? undefined, locale, signal },
        ),
      ),
  });
}

/**
 * TCK-597 (A15) — la boîte des avis reçus : UNE requête paginée, filtrée par le serveur
 * (`GET /api/reviews/received`). Elle remplace une requête par bien, filtrée côté client.
 */
export type ReceivedSubjectType = 'property' | 'agent' | 'agency' | 'service_provider';
export type ReceivedStatus = 'pending' | 'approved' | 'reported';

export interface ReceivedReviewsParams {
  readonly propertyId?: number;
  readonly replied?: boolean;
  readonly status?: ReceivedStatus;
  readonly subjectType?: ReceivedSubjectType;
  readonly page?: number;
}

export const RECEIVED_REVIEWS_PER_PAGE = 20;

/**
 * TCK-2863 / TCK-2864 — la boîte rend aussi, sur tout l'ensemble filtré (sujet, réponse ; jamais le
 * statut) et quelle que soit la page : la répartition 5 → 1 des avis PUBLIÉS et le nombre d'avis qui
 * attendent leur validation. Absents d'une API plus ancienne.
 */
export type ReceivedReviewsResponse = PaginatedResponse<Review> & {
  meta: PaginatedResponse<Review>['meta'] & {
    distribution?: Partial<Record<'1' | '2' | '3' | '4' | '5', number>>;
    pending_count?: number;
  };
};

/** `enabled` : TCK-2635 — le compte de l'onglet « Reçus » ne se demande qu'à qui peut en recevoir. */
export function useReceivedReviews(params: ReceivedReviewsParams, options: { readonly enabled?: boolean } = {}) {
  const filter: Record<string, string> = {};
  if (params.propertyId) filter.property_id = String(params.propertyId);
  if (params.replied !== undefined) filter.replied = params.replied ? '1' : '0';
  if (params.status) filter.status = params.status;
  if (params.subjectType) filter.subject_type = params.subjectType;

  const spatieParams: SpatieQueryParams = {
    filter,
    page: params.page ?? 1,
    per_page: RECEIVED_REVIEWS_PER_PAGE,
  };

  return useApiQuery<ReceivedReviewsResponse>(
    ['received-reviews', params],
    '/api/reviews/received',
    { params: spatieParams, enabled: options.enabled },
  );
}

/**
 * TCK-597 (C18, P20) — ce que l'utilisateur peut noter, calculé par le serveur
 * (`GET /api/me/review-opportunities`) : un bien, un agent, une agence ou un prestataire, avec la
 * preuve (visite, bail, réservation, intervention) qui l'y autorise. Remplace l'assemblage
 * réservations + baux fait ici.
 */
export type ReviewOpportunityType = 'property' | 'agent' | 'agency' | 'service_provider';
export type ReviewContextType = 'visit' | 'lease' | 'booking' | 'maintenance_request';

export interface ReviewOpportunity {
  readonly type: ReviewOpportunityType;
  readonly subject: { readonly id: number; readonly title: string | null; readonly slug: string | null };
  readonly context: { readonly type: ReviewContextType; readonly id: number };
}

/**
 * TCK-2863 — un bail CLÔTURÉ depuis peu, à noter (`lease_closed`, clé sœur de `data`) : `target` est
 * l'opportunité « bien » de ce bail, à poster telle quelle.
 */
export interface LeaseClosedOpportunity {
  readonly kind: 'lease_closed';
  readonly lease: { readonly id: number; readonly end_date: string; readonly property_title: string | null };
  readonly target: ReviewOpportunity;
}

export function useReviewOpportunities() {
  return useApiQuery<{ data: ReviewOpportunity[]; lease_closed?: LeaseClosedOpportunity[] }>(
    ['profile-reviews', 'opportunities'],
    '/api/me/review-opportunities',
  );
}

export interface PostReviewVariables {
  readonly opportunity: ReviewOpportunity;
  readonly rating: number;
  readonly content?: string;
}

/** L'endpoint de dépôt de chaque cible. Le prestataire nomme l'intervention qui l'autorise. */
export function reviewStorePath(opportunity: ReviewOpportunity): string {
  const id = opportunity.subject.id;
  switch (opportunity.type) {
    case 'property':
      return cheminApi`/api/properties/${id}/reviews`;
    case 'agent':
      return cheminApi`/api/agents/${id}/reviews`;
    case 'agency':
      return cheminApi`/api/agencies/${id}/reviews`;
    case 'service_provider':
      return cheminApi`/api/service-providers/${id}/reviews`;
  }
}

export function usePostReview() {
  return useApiMutation<ApiResponse<Review>, PostReviewVariables>(
    {
      path: ({ opportunity }) => reviewStorePath(opportunity),
      method: 'POST',
      body: ({ opportunity, rating, content }) => ({
        rating,
        content: content || undefined,
        ...(opportunity.type === 'service_provider'
          ? { maintenance_request_id: opportunity.context.id }
          : {}),
      }),
    },
    {
      // Le formulaire s'efface quand l'opportunité notée n'est plus lue : il resterait à envoyer.
      attendreLaRelecture: true,
      invalidate: [['profile-reviews']],
    },
  );
}

export function useReplyReview() {
  return useApiMutation<ApiResponse<Review>, { reviewId: number; reply_content: string }>(
    {
      path: ({ reviewId }) => cheminApi`/api/reviews/${reviewId}/reply`,
      method: 'POST',
      body: ({ reply_content }) => ({ reply_content }),
    },
    {
      // La réponse se referme sur la lecture : elle remontrerait l'ancienne.
      attendreLaRelecture: true,
      invalidate: [['received-reviews']],
    },
  );
}
