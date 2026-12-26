'use client';
import { useEffect, useRef } from 'react';
import { ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { LienLocalise } from '@/components/shared/LienLocalise';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import type { VisiteSurCeBien, VisitesSurCeBien } from '@/lib/queries/visites-sur-ce-bien';
import { heureMuraleADakar } from '@/lib/visites/heure-de-dakar';
import { RecapDuBien, type BienDeLaVisite } from './RecapDuBien';
import { useLibellesDeVisite } from './useLibellesDeVisite';

interface LimiteAtteinteProps {
  readonly property: BienDeLaVisite;
  readonly limite: VisitesSurCeBien;
}

/** TCK-3959 (P339.06) — à la limite : les visites en cours, chacune à un clic de son annulation, au lieu du formulaire. */
export function LimiteAtteinte({ property, limite }: LimiteAtteinteProps) {
  const t = useTranslations('propertyVisitDialog.limit');
  const fmt = useFormatteurs();
  const libelles = useLibellesDeVisite();
  const titreRef = useRef<HTMLHeadingElement>(null);

  // La lecture finit après l'ouverture : le contrôle qui avait le focus vient de quitter l'écran.
  useEffect(() => titreRef.current?.focus(), []);

  /** Une tranche se dit par sa phrase, jamais par une heure (TCK-2503). */
  function quand({ scheduled_at, preferred_window }: VisiteSurCeBien): string {
    if (scheduled_at === null) return t('noDate');
    if (preferred_window === null) return fmt.dateTime(scheduled_at, { dateStyle: 'full', timeStyle: 'short' });
    const jour = heureMuraleADakar(new Date(scheduled_at)).slice(0, 10);
    return `${libelles.jourLong(jour)}, ${libelles.phrase(preferred_window)}`;
  }

  return (
    <div className="space-y-4 bg-background px-4 pb-6 pt-4 md:px-5">
      <RecapDuBien property={property} />
      <div>
        <h2
          ref={titreRef}
          tabIndex={-1}
          className="font-display text-lg font-semibold tracking-[-0.02em] text-foreground outline-none"
        >
          {t('heading', { count: limite.visits.length })}
        </h2>
        <p className="mt-1 bg-background text-sm text-muted-foreground">{t('hint')}</p>
      </div>
      <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
        {limite.visits.map((visite) => (
          <li key={visite.id}>
            <LienLocalise
              href={`/app/visits/${visite.id}`}
              className="flex min-h-12 w-full items-center gap-3 rounded-2xl bg-card px-3 py-2.5 text-muted-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-foreground first-letter:uppercase">{quand(visite)}</span>
                <span className="block text-[0.8125rem]">{t(`status.${visite.status}`)}</span>
              </span>
              <ChevronRight className="size-4 flex-none" aria-hidden />
            </LienLocalise>
          </li>
        ))}
      </ul>
    </div>
  );
}
