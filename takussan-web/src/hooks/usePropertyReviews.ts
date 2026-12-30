'use client';
import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { espaceDeLOnglet } from '@/lib/espace-de-l-onglet';
import { apiFetch } from '@/lib/api';
import { submitReview, submitReviewReply } from '@/app/actions/property';
import type { PropertyReviewsResponse } from '@/types/review';

type State = {
  data: PropertyReviewsResponse | null;
  loading: boolean;
  error: string | null;
};

/**
 * TCK-1483 (P103.07) — `actif` : faux, rien n'est demandé. `PropertyReviews` ne l'allume qu'à
 * l'approche de sa section : les avis, en bas de fiche, ne coûtent plus une requête à chaque visite.
 */
export function usePropertyReviews(slug: string, propertyId: number, actif = true) {
  const t = useTranslations('propertyReviews');
  const [state, setState] = useState<State>({ data: null, loading: true, error: null });
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    if (!slug || !actif) return;
    let cancelled = false;
    apiFetch<PropertyReviewsResponse>(`/public/properties/${slug}/reviews`)
      .then((res) => {
        if (!cancelled) setState({ data: res, loading: false, error: null });
      })
      .catch(() => {
        if (!cancelled)
          setState({ data: null, loading: false, error: t('loadError') });
      });
    return () => {
      cancelled = true;
    };
  }, [slug, reloadTick, t, actif]);

  const refetch = useCallback(() => setReloadTick((t) => t + 1), []);

  const submit = useCallback(
    async (payload: { rating: number; title?: string; content?: string }) => {
      const res = await submitReview(propertyId, payload, espaceDeLOnglet());
      if (!res.ok) throw new Error(res.message);
      refetch();
    },
    [propertyId, refetch],
  );

  const reply = useCallback(
    async (reviewId: number, replyContent: string) => {
      const res = await submitReviewReply(reviewId, replyContent, espaceDeLOnglet());
      if (!res.ok) throw new Error(res.message);
      refetch();
    },
    [refetch],
  );

  return { ...state, submit, reply, refetch };
}
