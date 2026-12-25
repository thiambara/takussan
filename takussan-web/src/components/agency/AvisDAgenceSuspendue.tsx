'use client';

import { Lock } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { cn } from '@/lib/utils';
import type { AgencySuspension } from '@/types/agency-suspension';

const LIEN = 'rounded-sm font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/**
 * TCK-3617 (P295.05, ADR-0048) — à la place des gestes que l'API ne rend plus : l'agence du dossier est suspendue, et ce
 * qui reste possible. Pour le TIERS seul (`agency_suspension` est `null` pour l'équipe, qui lit `AgencySuspendedBanner`).
 * Le contact est le réglage de l'assistance Takussan : vide, la ligne de l'urgence ne se rend pas.
 */
export function AvisDAgenceSuspendue({ suspension, className }: { readonly suspension?: AgencySuspension | null; readonly className?: string }) {
  const t = useTranslations('agencySuspension.tiers');
  if (!suspension) return null;
  const { phone, email } = suspension;

  return (
    <div role="status" data-testid="avis-agence-suspendue" className={cn('flex items-start gap-2 rounded-xl bg-muted p-4 text-sm text-foreground', className)}>
      <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 space-y-1 text-pretty">
        <p>
          <span className="font-semibold">{t('title')}</span> {t('body')}
        </p>
        {phone || email ? (
          <p className="flex flex-wrap gap-x-2">
            <span>{t('urgence')}</span>
            {phone ? (
              <a href={`tel:${phone.replace(/\s/g, '')}`} className={LIEN}>
                {phone}
              </a>
            ) : null}
            {email ? (
              <a href={`mailto:${email}`} className={cn(LIEN, 'break-all')}>
                {email}
              </a>
            ) : null}
          </p>
        ) : null}
      </div>
    </div>
  );
}
