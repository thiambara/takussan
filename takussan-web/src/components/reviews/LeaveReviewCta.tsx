'use client';

import Link from 'next/link';

import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Star } from 'lucide-react';
import { useTranslations } from 'next-intl';

interface LeaveReviewCtaProps {
  /**
   * Short context shown above the CTA (e.g. "Votre séjour est terminé").
   * Optional — falls back to a generic prompt.
   */
  context?: string;
  /**
   * Human-readable label for the bien being reviewed. Displayed inline to give
   * the user a second visual confirmation before they click through.
   */
  propertyTitle?: string | null;
}

/**
 * L'invitation à noter, après un séjour ou un bail. TCK-4064 (P364.01) — elle ouvre « Mes avis », onglet « à laisser » :
 * la page publique d'un bien loué n'a pas de formulaire, et celle d'un bien privé ou archivé est introuvable.
 */
export function LeaveReviewCta({ context, propertyTitle }: LeaveReviewCtaProps) {
  const t = useTranslations('reviews.cta');

  return (
    <section
      className="rounded-xl border border-warning/30 bg-warning/10 p-5"
      aria-label={t('aria')}
    >
      <div className="flex flex-wrap items-start gap-4 justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Star className="size-4 fill-warning text-warning" aria-hidden />
            <h2 className="text-sm font-semibold text-foreground">
              {t('title')}
            </h2>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {context ?? t('body')}
            {propertyTitle && (
              <>
                {' '}{t('forProperty')}{' '}
                <span className="font-medium text-foreground">{propertyTitle}</span>.
              </>
            )}
          </p>
        </div>
        <Link
          href="/app/profile/reviews?onglet=a-laisser"
          className={cn(buttonVariants({ size: 'lg' }), 'h-11 shrink-0 px-4')}
          data-testid="leave-review-cta"
        >
          {t('action')}
        </Link>
      </div>
    </section>
  );
}
