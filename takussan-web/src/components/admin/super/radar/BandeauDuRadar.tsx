'use client';

import { useTranslations } from 'next-intl';
import { ChevronRight } from 'lucide-react';

import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import type { RadarDashboardResponse } from '@/types/radar';

import { SOURCES_DISPARUES, TOUTES_LES_ETAPES, type FiltreDesAnnonces } from './annonces/vue';

interface BandeauDuRadarProps {
  readonly compteurs: RadarDashboardResponse['data'] | undefined;
  readonly chargement: boolean;
  readonly filtre: FiltreDesAnnonces;
  readonly onFiltre: (filtre: FiltreDesAnnonces) => void;
}

/** Le parcours d'une annonce, dans l'ordre où l'opérateur la traite (décision 4a : « À relire » d'abord). */
const PARCOURS = ['extracted', 'reviewed', 'contacted', 'consented', 'published'] as const;

type Ton = 'danger' | 'alerte' | undefined;

interface CaseProps {
  readonly valeur: FiltreDesAnnonces;
  readonly compte: number;
  readonly ton?: Ton;
  readonly filtre: FiltreDesAnnonces;
  readonly onBasculer: (valeur: FiltreDesAnnonces) => void;
}

function Case({ valeur, compte, ton, filtre, onBasculer }: CaseProps) {
  const t = useTranslations('superAdmin.pages.radar.annonces');
  return (
    <button
      type="button"
      onClick={() => onBasculer(valeur)}
      aria-pressed={filtre === valeur}
      data-testid={`radar-counter-${valeur}`}
      className={cn(
        'group relative flex flex-none flex-col justify-center rounded-md px-2.5 py-1.5 text-left outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring',
        'max-md:h-13 max-md:rounded-lg max-md:border max-md:border-border max-md:bg-card max-md:px-3',
        'aria-pressed:bg-primary/10 max-md:aria-pressed:border-primary/40',
        'md:aria-pressed:after:absolute md:aria-pressed:after:inset-x-2.5 md:aria-pressed:after:bottom-0 md:aria-pressed:after:h-0.5 md:aria-pressed:after:rounded-full md:aria-pressed:after:bg-primary',
      )}
    >
      <span className="text-[0.75rem] whitespace-nowrap text-muted-foreground group-aria-pressed:font-semibold group-aria-pressed:text-foreground">
        {t(`filtres.${valeur}`)}
      </span>
      <span
        className={cn(
          'font-display text-[1.0625rem] leading-tight font-semibold tabular-nums md:text-[1.125rem]',
          compte === 0 ? 'text-muted-foreground' : ton === 'danger' ? 'text-destructive' : ton === 'alerte' ? 'text-warning' : 'text-foreground',
        )}
      >
        {compte}
      </span>
    </button>
  );
}

/**
 * TCK-3065 (audit 12, chantier C ; maquette `console-f12-annonces` a) — le parcours complet en compteurs-filtres :
 * À relire › À contacter › Contactées › Accord reçu › Publiées, puis Échouées, Sources disparues (décision 6a, ton
 * d'alerte) et Extraction en attente (`captured` : extraction en cours ou garée — « En attente » seul a un autre sens
 * dans Annonceurs). Chaque case pose sa file ; la case pressée, recliquée, ouvre « Toutes les étapes ».
 *
 * Au téléphone, la même rangée défile, une carte par case.
 */
export function BandeauDuRadar({ compteurs, chargement, filtre, onFiltre }: BandeauDuRadarProps) {
  const t = useTranslations('superAdmin.pages.radar.annonces');

  if (chargement) {
    return (
      <div
        aria-hidden="true"
        data-testid="radar-counters-chargement"
        className="flex h-[3.625rem] items-center gap-6 overflow-hidden rounded-xl border border-border bg-card px-4"
      >
        {Array.from({ length: 8 }, (_, i) => (
          <span key={i} className="flex flex-none flex-col gap-1.5">
            <Skeleton className="h-2 w-16" />
            <Skeleton className="h-3.5 w-6" />
          </span>
        ))}
      </div>
    );
  }

  const basculer = (suivante: FiltreDesAnnonces) => onFiltre(filtre === suivante ? TOUTES_LES_ETAPES : suivante);

  return (
    <section
      aria-label={t('bandeauAria')}
      data-testid="radar-counters"
      className="flex items-center gap-2 overflow-x-auto [scrollbar-width:none] max-md:-mx-4 max-md:px-4 md:gap-1 md:rounded-xl md:border md:border-border md:bg-card md:px-2 md:py-1"
    >
      {PARCOURS.map((etape, i) => (
        <span key={etape} className="flex flex-none items-center gap-1">
          {i > 0 ? <ChevronRight className="hidden size-3.5 flex-none text-muted-foreground md:block" aria-hidden="true" /> : null}
          <Case valeur={etape} compte={compteurs?.stages[etape] ?? 0} filtre={filtre} onBasculer={basculer} />
        </span>
      ))}
      <span className="mx-1.5 hidden h-8 w-px flex-none bg-border md:block" aria-hidden="true" />
      <Case valeur="extraction_failed" compte={compteurs?.stages.extraction_failed ?? 0} ton="danger" filtre={filtre} onBasculer={basculer} />
      <Case valeur={SOURCES_DISPARUES} compte={compteurs?.source_gone_online ?? 0} ton="alerte" filtre={filtre} onBasculer={basculer} />
      <Case valeur="captured" compte={compteurs?.stages.captured ?? 0} filtre={filtre} onBasculer={basculer} />
    </section>
  );
}
