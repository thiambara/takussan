'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useSubmitVisitFeedback } from '@/lib/queries/visits';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { cn } from '@/lib/utils';

interface Props {
  visitId: number;
  role: 'customer' | 'agent';
  onSubmitted?: () => void;
}

/**
 * TCK-075 — Minimal 2-field feedback form (rating 1–5 + comment).
 *
 * The backend gates submission by role ({@see PropertyVisitController::feedback}).
 * `customer` renders for the visitor, `agent` for the managing agent — both
 * can co-exist on the same visit. TCK-3999 — aucune note de départ : « Envoyer » attend qu'on en choisisse une.
 */
export function VisitFeedbackForm({ visitId, role, onSubmitted }: Props) {
  const t = useTranslations('visits.feedbackForm');
  const messageErreur = useMessageErreurApi();
  const mutation = useSubmitVisitFeedback(visitId);
  const [rating, setRating] = useState<number | null>(null);
  const [comment, setComment] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<boolean>(false);

  async function handleSubmit(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    if (rating === null) return;
    setError(null);
    try {
      await mutation.mutateAsync({
        role,
        rating,
        comment: comment || undefined,
      });
      setSuccess(true);
      onSubmitted?.();
    } catch (err) {
      const message = messageErreur(err, t('error'));
      setError(message);
    }
  }

  if (success) {
    return (
      <p className="text-sm text-success">
        {t('success', { role: role === 'customer' ? t('roleVisitor') : t('roleAgent') })}
      </p>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <p className="text-sm font-medium text-foreground">
        {role === 'customer' ? t('titleCustomer') : t('titleAgent')}
      </p>
      {/* Un `fieldset` et non un `label` : un label qui enveloppe cinq boutons renvoie tout clic
          sur son texte vers le premier d'entre eux (revue design 2026-09-16). */}
      <fieldset className="space-y-1 text-sm">
        <legend className="mb-1 text-muted-foreground">{t('ratingLabel')}</legend>
        <div className="flex gap-1.5">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setRating(n)}
              aria-pressed={n === rating}
              className={cn(
                'size-11 rounded-full border text-sm font-semibold tabular-nums transition-[color,background-color,border-color,scale] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.96] sm:size-9',
                rating !== null && n <= rating
                  ? 'border-warning/30 bg-warning/10 text-warning'
                  : 'border-border bg-card text-muted-foreground hover:bg-muted',
              )}
              aria-label={t('starsAria', { count: n })}
            >
              {n}
            </button>
          ))}
        </div>
      </fieldset>
      <label className="block space-y-1 text-sm">
        <span className="text-muted-foreground">{t('commentLabel')}</span>
        <Textarea
          profil="texte-long"
          rows={3}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          // TCK-1491 — la borne de l'API (`FeedbackPropertyVisitRequest`, max:2000).
          maxLength={2000}
          placeholder={
            role === 'customer' ? t('placeholderCustomer') : t('placeholderAgent')
          }
        />
      </label>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" disabled={rating === null || mutation.isPending}>
        {mutation.isPending ? t('submitting') : t('submit')}
      </Button>
    </form>
  );
}
