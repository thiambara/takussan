import { titreTypographie } from '@/lib/guides/typographie';
import NextLink from 'next/link';
import { getFormatter, getTranslations } from 'next-intl/server';
import { PenLine } from 'lucide-react';

import { cheminLocalise } from '@/i18n/routing';
import type { Guide } from '@/lib/guides/contenu';
import { cn } from '@/lib/utils';

/** La date d'un guide, longue, au fuseau de Dakar : celle du texte, sauf demande contraire. */
export async function dateDuGuide(guide: Guide, jour: string = guide.updated): Promise<string> {
  const format = await getFormatter({ locale: guide.langue });
  return format.dateTime(new Date(`${jour}T12:00:00Z`), { dateStyle: 'long', timeZone: 'Africa/Dakar' });
}

/** Un guide en carte — l'index et « À lire aussi ». */
export async function CarteDeGuide({ guide, className }: { readonly guide: Guide; readonly className?: string }) {
  const t = await getTranslations({ locale: guide.langue, namespace: 'guides' });
  return (
    <NextLink
      href={cheminLocalise(`/guides/${guide.slug}`, guide.langue)}
      className={cn(
        'flex flex-col rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/40 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring',
        className,
      )}
    >
      <span className="text-xs font-semibold uppercase tracking-widest text-primary-deep">{t(`themes.${guide.theme}`)}</span>
      <span className="mt-1.5 font-display text-base font-semibold leading-snug text-foreground">{titreTypographie(guide.title, guide.langue)}</span>
      <span className="mt-1.5 line-clamp-3 text-sm leading-relaxed text-muted-foreground">{guide.description}</span>
      <span className="mt-auto flex items-center gap-1.5 pt-3 text-xs text-muted-foreground">
        <PenLine className="size-3.5" aria-hidden="true" />
        {guide.reviewedOn === null
          ? t('signature.card', { date: await dateDuGuide(guide), count: guide.minutes })
          : t('signature.cardReviewed', { date: await dateDuGuide(guide, guide.reviewedOn), count: guide.minutes })}
      </span>
    </NextLink>
  );
}
