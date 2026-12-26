'use client';
import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { Star, MessageSquareReply, Pencil } from 'lucide-react';
import { usePropertyReviews } from '@/hooks/usePropertyReviews';
import { useIntersectionObserver } from '@/hooks/useIntersectionObserver';
import { useAuth } from '@/context/AuthContext';
import { getReviewEligibility } from '@/app/actions/property';
import { PropertyReviewForm } from './PropertyReviewForm';
import { PropertyReviewReplyForm } from './PropertyReviewReplyForm';
import { ReviewReportButton } from '@/components/reports/ReviewReportButton';
import type { PropertyReview } from '@/types/review';
import { NOTE } from './format-de-la-note';

interface PropertyReviewsProps {
  slug: string;
  propertyId: number;
  averageRating: number | null;
  reviewsCount: number;
  /**
   * Property owner user id — required to show the "Répondre" CTA to the right
   * account. Null for listings where the owner card isn't loaded.
   */
  ownerId?: number | null;
  /**
   * Property agency id — used to show the "Répondre" CTA to agents belonging
   * to the listing agency (matches backend policy in `ReviewController@reply`).
   */
  agencyId?: number | null;
}

/**
 * P06.05 / TCK-721 — la date d'un avis suit la langue de la page. Elle était figée en `'fr-FR'` :
 * sous `/en`, la fiche publique affichait « 12 oct. 2026 ».
 */
const DATE_D_AVIS = { day: 'numeric', month: 'short', year: 'numeric' } as const;

interface ReviewItemProps {
  review: PropertyReview;
  canReply: boolean;
  onReply: (reviewId: number, replyContent: string) => Promise<void>;
}

function ReviewItem({ review, canReply, onReply }: ReviewItemProps) {
  const t = useTranslations('propertyReviews');
  // Libellé partagé avec la fiche publique d'agence et d'agent (`ReviewsSection`).
  const tNote = useTranslations('publicProfile.reviews');
  const fmt = useFormatteurs();
  const [editing, setEditing] = useState(false);
  const hasReply = Boolean(review.reply_content);
  // TCK-1781 — l'API rend `name` nul pour un auteur effacé ou sans nom.
  const nomAuteur = review.author.name || tNote('anonymous');

  return (
    <li className="border-b border-border pb-4 last:border-b-0">
      <div className="flex items-start gap-3">
        <div className="relative size-10 rounded-full overflow-hidden bg-muted shrink-0">
          {review.author.avatar_url ? (
            <Image
              src={review.author.avatar_url}
              alt={nomAuteur}
              fill
              sizes="40px"
              className="object-cover"
            />
          ) : (
            <div className="flex h-full items-center justify-center text-sm font-semibold text-muted-foreground">
              {nomAuteur.charAt(0).toUpperCase()}
            </div>
          )}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-baseline justify-between gap-2 flex-wrap">
            <p className="font-medium text-foreground">{nomAuteur}</p>
            <time className="text-xs text-muted-foreground">{fmt.date(review.created_at, DATE_D_AVIS)}</time>
          </div>
          <div
            role="img"
            aria-label={tNote('ratingAria', { rating: String(review.rating) })}
            className="flex items-center gap-0.5 mt-0.5"
          >
            {[1, 2, 3, 4, 5].map((n) => (
              <Star
                key={n}
                className={`size-3.5 ${
                  n <= review.rating ? 'fill-primary text-primary' : 'text-muted-foreground'
                }`}
              />
            ))}
          </div>
          {review.title && <p className="font-medium text-foreground mt-2">{review.title}</p>}
          {review.content && <p className="text-sm text-foreground mt-1">{review.content}</p>}
          <div className="mt-2">
            <ReviewReportButton reviewId={review.id} />
          </div>

          {hasReply && !editing && (
            <div
              className="mt-3 ml-2 pl-3 border-l-2 border-border text-sm text-muted-foreground"
              data-testid="review-reply"
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <p className="text-xs font-medium text-muted-foreground">
                  {t('agentReply')}
                  {review.replied_at && (
                    <span className="ml-2 text-muted-foreground font-normal">
                      · {fmt.date(review.replied_at, DATE_D_AVIS)}
                    </span>
                  )}
                </p>
                {canReply && (
                  <button
                    type="button"
                    onClick={() => setEditing(true)}
                    className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                  >
                    <Pencil className="size-3" aria-hidden /> {t('edit')}
                  </button>
                )}
              </div>
              <p className="mt-1 whitespace-pre-line">{review.reply_content}</p>
            </div>
          )}

          {canReply && !hasReply && !editing && (
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted/60"
              data-testid="review-reply-trigger"
            >
              <MessageSquareReply className="size-3.5" aria-hidden />
              {t('reply')}
            </button>
          )}

          {canReply && editing && (
            <PropertyReviewReplyForm
              reviewId={review.id}
              initialContent={review.reply_content}
              onSubmit={async (id, content) => {
                await onReply(id, content);
                setEditing(false);
              }}
              onCancel={() => setEditing(false)}
            />
          )}
        </div>
      </div>
    </li>
  );
}

function RatingDistribution({
  distribution,
  total,
}: {
  distribution: Record<'5' | '4' | '3' | '2' | '1', number>;
  total: number;
}) {
  const keys: Array<'5' | '4' | '3' | '2' | '1'> = ['5', '4', '3', '2', '1'];
  return (
    <div className="space-y-1.5">
      {keys.map((k) => {
        const count = distribution[k] ?? 0;
        const pct = total > 0 ? Math.round((count / total) * 100) : 0;
        return (
          <div key={k} className="flex items-center gap-2 text-sm">
            <span className="w-4 text-muted-foreground">{k}</span>
            <Star className="size-3.5 fill-primary text-primary" aria-hidden />
            <div className="flex-1 h-2 rounded-full bg-muted overflow-hidden">
              <div
                className="h-full bg-primary"
                style={{ width: `${pct}%` }}
                aria-hidden
              />
            </div>
            <span className="w-8 text-right text-xs text-muted-foreground">{count}</span>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Determine whether the currently authenticated user may reply publicly to
 * reviews on a property. Mirrors the backend rule in `ReviewController@reply`:
 * owner, matching agency member, or admin.
 */
export function canReplyToReview({
  userId,
  userRoles,
  userAgencyId,
  ownerId,
  propertyAgencyId,
}: {
  userId: number | null | undefined;
  userRoles: readonly string[];
  userAgencyId: number | null | undefined;
  ownerId: number | null | undefined;
  propertyAgencyId: number | null | undefined;
}): boolean {
  if (!userId) return false;
  // TCK-3090 (ADR-0144) — le rôle `super_admin` n'ouvre rien hors de la console : répondre suit le bien.
  if (ownerId && userId === ownerId) return true;
  if (userAgencyId && propertyAgencyId && userAgencyId === propertyAgencyId) return true;
  return false;
}

export function PropertyReviews({
  slug,
  propertyId,
  averageRating,
  reviewsCount,
  ownerId,
  agencyId,
}: PropertyReviewsProps) {
  const t = useTranslations('propertyReviews');
  const fmt = useFormatteurs();
  const { user } = useAuth();
  // TCK-1483 (P103.07) — les avis ne sont demandés qu'à l'approche de leur section (400 px), et
  // une fois approchée elle le reste. Sans `IntersectionObserver`, la lecture part au montage.
  const sectionRef = useRef<HTMLElement>(null);
  const [sansObservateur] = useState(() => typeof IntersectionObserver === 'undefined');
  const enApproche = useIntersectionObserver(sectionRef, { rootMargin: '400px' });
  const [approchee, setApprochee] = useState(false);
  if (enApproche && !approchee) setApprochee(true);
  const { data, loading, error, submit, reply } = usePropertyReviews(
    slug,
    propertyId,
    approchee || sansObservateur,
  );

  // TCK-180 — gate the review form on history. The endpoint requires
  // auth, so anonymous users skip the call and simply never see the form.
  const [eligibility, setEligibility] = useState<{
    slug: string;
    userId: number;
    result: { eligible: boolean; alreadyReviewed: boolean };
  } | null>(null);

  // TCK-1764 (P172.04) — le compte, pas l'objet `user` que chaque `refreshUser()` remplace.
  const userId = user?.id ?? null;
  useEffect(() => {
    let cancelled = false;
    if (userId === null) return;
    (async () => {
      const result = await getReviewEligibility(slug);
      if (!cancelled) setEligibility({ slug, userId, result });
    })();
    return () => {
      cancelled = true;
    };
  }, [slug, userId]);

  const canReply = canReplyToReview({
    userId: user?.id,
    userRoles: user?.roles ?? [],
    userAgencyId: user?.agency_id ?? null,
    ownerId,
    propertyAgencyId: agencyId,
  });

  const activeEligibility =
    user && eligibility?.slug === slug && eligibility.userId === user.id
      ? eligibility.result
      : null;

  // TCK-1762 (P172.02) — l'avis créé attend la modération : la liste publique relue ne le montre
  // pas. C'est la réponse de l'envoi qui établit « déjà laissé », sans attendre une relecture.
  async function envoyerAvis(payload: { rating: number; title?: string; content?: string }) {
    await submit(payload);
    if (user) {
      setEligibility({ slug, userId: user.id, result: { eligible: true, alreadyReviewed: true } });
    }
  }

  const showReviewForm =
    !!user &&
    !!activeEligibility &&
    activeEligibility.eligible &&
    !activeEligibility.alreadyReviewed;

  return (
    <section ref={sectionRef} id="avis" className="space-y-4 scroll-mt-24">
      <div className="flex items-baseline justify-between gap-2 flex-wrap">
        <h2 className="text-xl font-semibold text-foreground">
          {t('title')} {reviewsCount > 0 && <span className="text-muted-foreground text-base">({reviewsCount})</span>}
        </h2>
        {averageRating != null && (
          <div className="flex items-center gap-1 text-sm">
            <Star className="size-4 fill-primary text-primary" aria-hidden />
            <span className="font-semibold">{fmt.nombre(averageRating, NOTE)}</span>
          </div>
        )}
      </div>

      {data && data.meta.total > 0 && (
        <div className="grid sm:grid-cols-[180px_1fr] gap-4 rounded-xl border border-border p-4">
          <div>
            <p className="text-3xl font-bold text-foreground">
              {fmt.nombre(data.meta.average ?? 0, NOTE)}
            </p>
            <p className="text-xs text-muted-foreground">{t('countSuffix', { count: data.meta.total })}</p>
          </div>
          <RatingDistribution distribution={data.meta.distribution} total={data.meta.total} />
        </div>
      )}

      {loading && <p className="text-sm text-muted-foreground">{t('loading')}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {data && data.data.length > 0 && (
        <ul className="space-y-4">
          {data.data.map((r) => (
            <ReviewItem key={r.id} review={r} canReply={canReply} onReply={reply} />
          ))}
        </ul>
      )}
      {data && data.data.length === 0 && !loading && (
        <p className="text-sm text-muted-foreground">{t('empty')}</p>
      )}

      {showReviewForm && <PropertyReviewForm onSubmit={envoyerAvis} />}
      {user && activeEligibility && !activeEligibility.eligible && !activeEligibility.alreadyReviewed && (
        <p className="rounded-xl bg-card p-4 text-sm text-muted-foreground">
          {t('notEligible')}
        </p>
      )}
      {user && activeEligibility?.alreadyReviewed && (
        <p className="rounded-xl bg-card p-4 text-sm text-muted-foreground">
          {t('alreadyReviewed')}
        </p>
      )}
    </section>
  );
}
