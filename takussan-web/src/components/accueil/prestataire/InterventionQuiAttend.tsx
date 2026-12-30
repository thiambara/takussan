'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Wrench } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';

import { buttonVariants } from '@/components/ui/button';
import type { Locale } from '@/i18n/config';
import type { InterventionQuiAttend as Donnee } from '@/lib/accueil/intervention-qui-attend';
import { formatDate } from '@/lib/format';
import { delaiDeReponse } from '@/lib/maintenance/delai-de-reponse';
import { cn } from '@/lib/utils';

/**
 * P305.03 (TCK-3591) — le rappel en tête de l'accueil du prestataire : l'intervention que l'agence a jointe à
 * l'invitation, tant qu'elle n'est pas prise. « Voir l'intervention » rouvre l'assistant, seul écran où il la lit
 * avant de l'accepter (ADR-0122).
 */
export function InterventionQuiAttend({ spProfileId, intervention }: Donnee) {
  const t = useTranslations('accueil.prestataire.enAttente');
  const locale = useLocale() as Locale;
  const [maintenant] = useState(() => Date.now());
  const delai = delaiDeReponse(intervention.respond_by, maintenant);
  const echeance =
    delai === null
      ? null
      : delai.forme === 'avant'
        ? t('avant', { date: formatDate(intervention.respond_by ?? '', locale, { dateStyle: undefined, day: 'numeric', month: 'short' }) })
        : delai.forme === 'sous'
          ? t('sous', { heures: delai.heures })
          : t('depassee');
  const detail = [intervention.title || t('sansTitre'), intervention.agency?.name].filter(Boolean).join(' · ');

  return (
    <aside
      role="region"
      aria-label={t('titre')}
      className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border border-primary/30 bg-primary/5 p-4 text-foreground sm:flex-nowrap"
    >
      <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
        <Wrench className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-display text-base font-semibold">{t('titre')}</p>
        <p className="mt-0.5 text-sm text-pretty text-muted-foreground">{detail}</p>
        {/* Le délai se compte au montage : le rendu du serveur et celui du navigateur peuvent différer d'une heure. */}
        {echeance ? (
          <p suppressHydrationWarning className={cn('mt-0.5 text-sm', delai?.forme === 'depassee' && 'text-destructive')}>
            {echeance}
          </p>
        ) : null}
      </div>
      <Link href={`/onboarding/service-provider?sp=${spProfileId}`} className={cn(buttonVariants(), 'min-h-11 max-sm:w-full sm:shrink-0')}>
        {t('voir')}
      </Link>
    </aside>
  );
}
