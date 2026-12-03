'use client';

import { useTranslations } from 'next-intl';

import { LectureIndisponible } from '@/components/admin/super/briques';
import { Skeleton } from '@/components/ui/skeleton';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import { cn } from '@/lib/utils';

import { JOURS_DE_LA_SYNTHESE, useSyntheseDeLaCollecte } from './lectures';

/**
 * TCK-3067 — ce que la collecte a rapporté sur les 7 derniers jours, en quatre chiffres : passages, cartes lues, annonces
 * neuves, et publiées depuis ces neuves. Les sommes sont celles de `GET crawl/summary?days=7` (`RadarCrawlYield`), la
 * même source que la colonne « neuves · 7 j » de chaque site.
 */
export function SyntheseDeLaCollecte() {
  const t = useTranslations('superAdmin.pages.radar.collecte.summary');
  const fmt = useFormatteurs();
  const synthese = useSyntheseDeLaCollecte();

  const chiffres = synthese.data
    ? ([
        ['runs', synthese.data.data.runs],
        ['cards', synthese.data.data.cards],
        ['new', synthese.data.data.new],
        ['published', synthese.data.data.published_from_new],
      ] as const)
    : null;

  return (
    <section aria-labelledby="radar-collecte-synthese" className="space-y-2">
      <h2 id="radar-collecte-synthese" className="text-[0.75rem] font-semibold tracking-[0.06em] text-muted-foreground uppercase">
        {t('heading', { days: JOURS_DE_LA_SYNTHESE })}
      </h2>
      {synthese.isError ? (
        <LectureIndisponible quoi="compte" onRetry={() => void synthese.refetch()} />
      ) : (
        <dl className="grid grid-cols-2 overflow-hidden rounded-xl border border-border bg-card lg:grid-cols-4" data-testid="radar-collecte-synthese">
          {(chiffres ?? (['runs', 'cards', 'new', 'published'] as const).map((cle) => [cle, null] as const)).map(([cle, valeur], i) => (
            <div
              key={cle}
              className={cn('px-4 py-3', i % 2 === 1 && 'border-l border-border', i >= 2 && 'max-lg:border-t', i > 0 && 'lg:border-l')}
              data-testid={`radar-collecte-synthese-${cle}`}
            >
              <dt className="text-[0.75rem] text-muted-foreground">{t(cle)}</dt>
              <dd className="font-display text-[1.375rem] leading-tight font-semibold tabular-nums">
                {valeur === null ? <Skeleton className="mt-1 h-6 w-12" aria-hidden="true" /> : fmt.nombre(valeur)}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
