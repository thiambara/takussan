'use client';

import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';

import { type EtatDeLectureProps, PageDeConsole } from '@/components/admin/super/briques';
import { usePeutAgir } from '@/components/admin/super/briques/Geste';
import { SousNavigation } from '@/components/admin/super/briques/SousNavigation';
import type { PageHeaderProps } from '@/components/console/PageHeader';
import { Skeleton } from '@/components/ui/skeleton';
import type { ApiError } from '@/lib/api';
import { fetchRadarTargetRevisions, radarKeys } from '@/lib/queries/radar';
import { cn } from '@/lib/utils';
import type { PaginatedResponse } from '@/types/api';
import type { RadarTargetRevision } from '@/types/radar';

import { useComptesDesCibles, useReglageDeLaDemande, useSourcesDeLaCollecte } from './lectures';

/** L'onglet courant : il choisit la phrase de lecture seule qui suit le sous-titre. */
export type OngletDeLaCollecte = 'sites' | 'targets' | 'revisions';

/**
 * TCK-3067 — la ligne d'état du mécanisme, commune aux trois onglets : « 1 site allumé sur 2 · 3 cibles dont 2 actives ·
 * demande éteinte ». Chaque morceau vient de sa lecture (sites de `crawl/sources`, comptes de `GET targets`, état de
 * `GET demand`) ; une lecture en panne retire son morceau, jamais la ligne entière.
 */
export function EtatDeLaCollecte() {
  const t = useTranslations('superAdmin.pages.radar.collecte.state');
  const sources = useSourcesDeLaCollecte();
  const { toutes, actives } = useComptesDesCibles();
  const demande = useReglageDeLaDemande();

  if (sources.isPending && toutes.isPending && demande.isPending) {
    return <Skeleton className="h-5 w-80 max-w-full" data-testid="radar-collecte-etat-chargement" />;
  }

  const sites = sources.data?.data;
  const allumes = sites?.filter((s) => s.enabled).length ?? 0;
  const morceaux: string[] = [];
  if (sites) morceaux.push(t('sites', { on: allumes, total: sites.length }));
  if (toutes.data !== undefined && actives.data !== undefined) morceaux.push(t('targets', { count: toutes.data, active: actives.data }));
  if (demande.data) morceaux.push(demande.data.data.enabled ? t('demandOn') : t('demandOff'));

  return (
    <p className="flex items-center gap-2 text-ui text-foreground" data-testid="radar-collecte-etat">
      <span className={cn('size-2 flex-none rounded-full', allumes > 0 ? 'bg-success' : 'bg-muted-foreground/40')} aria-hidden="true" />
      <span>{morceaux.join(' · ')}</span>
    </p>
  );
}

/** La pastille d'un onglet : un compte sobre, lu aussi par un lecteur d'écran. */
function Compte({ n, libelle }: { readonly n: number; readonly libelle: string }) {
  return (
    <span className="rounded-full bg-muted px-1.5 text-[0.75rem] font-medium text-muted-foreground tabular-nums">
      <span aria-hidden="true">{n}</span>
      <span className="sr-only">{libelle}</span>
    </span>
  );
}

/** Les trois onglets « Sites · Cibles · Révisions de l'IA », lus dans l'inventaire (TCK-3035), avec leurs comptes. */
function OngletsDeLaCollecte() {
  const t = useTranslations('superAdmin.pages.radar.collecte.tabs');
  const sources = useSourcesDeLaCollecte();
  const { toutes } = useComptesDesCibles();
  const revisions = useQuery<PaginatedResponse<RadarTargetRevision>, ApiError>({
    queryKey: radarKeys.targetRevisions(1),
    queryFn: () => fetchRadarTargetRevisions(1),
    staleTime: 10_000,
  });
  const nSites = sources.data?.data.length;
  const nCibles = toutes.data;
  const nRevisions = revisions.data?.meta.total;
  return (
    <SousNavigation
      aria={t('aria')}
      pastilles={{
        '/super-admin/radar/collecte': nSites !== undefined ? <Compte n={nSites} libelle={t('sitesCount', { count: nSites })} /> : null,
        '/super-admin/radar/targets': nCibles !== undefined ? <Compte n={nCibles} libelle={t('targetsCount', { count: nCibles })} /> : null,
        '/super-admin/radar/targets/revisions':
          nRevisions !== undefined ? <Compte n={nRevisions} libelle={t('revisionsCount', { count: nRevisions })} /> : null,
      }}
    />
  );
}

interface PageDeLaCollecteProps extends Pick<PageHeaderProps, 'actions' | 'fil'> {
  readonly onglet: OngletDeLaCollecte;
  /** Le titre de la page ; « Collecte » par défaut (la fiche d'une cible y met son nom). */
  readonly titre?: ReactNode;
  /** Le sous-titre ; par défaut celui de Collecte, suivi au lecteur de la phrase de lecture seule de l'onglet. */
  readonly description?: ReactNode;
  readonly lecture?: Omit<EtatDeLectureProps, 'children' | 'className'>;
  readonly children: ReactNode;
}

/**
 * TCK-3067 (ADR-0142 § 4 amendé, audit 12 décision 2a) — **la tête commune de Collecte** : titre, sous-titre (qui RESTE
 * au `support`, la phrase de lecture seule vient à côté), la ligne d'état du mécanisme, puis les trois onglets. Elle
 * sert les quatre adresses (`/radar/collecte`, `/radar/targets`, `/radar/targets/[id]`, `/radar/targets/revisions`) ;
 * l'inventaire allume « Collecte » dans la colonne et l'onglet de l'adresse courante.
 */
export function PageDeLaCollecte({ onglet, titre, description, actions, fil, lecture, children }: PageDeLaCollecteProps) {
  const t = useTranslations('superAdmin.pages.radar.collecte');
  const tCrawl = useTranslations('superAdmin.pages.radar.crawl');
  const regle = usePeutAgir('platform.radar.publish');

  const sousTitre = description ?? (
    <span data-testid="radar-collecte-sous-titre">
      {tCrawl('subtitle')}
      {regle ? null : (
        <span className="text-encre-douce" data-testid="radar-collecte-lecture-seule">
          {' · '}
          {t(`readOnly.${onglet}`)}
        </span>
      )}
    </span>
  );

  return (
    <PageDeConsole
      title={titre ?? t('title')}
      description={sousTitre}
      actions={actions}
      fil={fil}
      sousNavigation={(
        <div className="space-y-4">
          <EtatDeLaCollecte />
          <OngletsDeLaCollecte />
        </div>
      )}
      lecture={lecture}
    >
      {children}
    </PageDeConsole>
  );
}
