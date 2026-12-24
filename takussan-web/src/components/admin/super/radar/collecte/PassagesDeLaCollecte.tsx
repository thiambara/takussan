'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Radar } from 'lucide-react';

import { EtatDeLecture } from '@/components/admin/super/briques';
import { StatusBadge } from '@/components/console';
import { DataTable, type DataTableColumn } from '@/components/console/DataTable';
import { Pagination } from '@/components/console/Pagination';
import { EmptyState } from '@/components/feedback';
import type { ApiError } from '@/lib/api';
import { useFormatteurs, VALEUR_ABSENTE } from '@/lib/format/useFormatteurs';
import { fetchRadarCrawlRuns, RADAR_POLL_MS, radarKeys } from '@/lib/queries/radar';
import type { PaginatedResponse } from '@/types/api';
import type { RadarCrawlRun } from '@/types/radar';
import { hrefDesAnnonces } from '../annonces/vue';
import { ARRETS_COLLECTE_RADAR, MOTIFS_RADAR } from '../codes-radar';
import { TON_DU_PASSAGE } from './tons';

const enCours = (run: RadarCrawlRun) => run.status === 'queued' || run.status === 'running';

/** Le libellé d'un motif d'arrêt (`radar.crawl.*`, onze motifs) ou d'un refus de lecture (`radar.fetch.*`), jamais son code. */
export function useLibelleDArret() {
  const t = useTranslations('superAdmin.pages.radar.crawl');
  const tRadar = useTranslations('superAdmin.pages.radar');
  return (code: string | null): string => {
    if (code === null) return VALEUR_ABSENTE;
    if (ARRETS_COLLECTE_RADAR[code]) return t(`stops.${ARRETS_COLLECTE_RADAR[code]}`);
    if (MOTIFS_RADAR[code]) return tRadar(`reasons.${MOTIFS_RADAR[code]}`);
    return code;
  };
}

/**
 * TCK-3067 — la table des passages : quand, quel site (et ce qui l'a lancé), l'issue (l'état et le motif d'arrêt), les
 * pages, les cartes, les annonces **nouvelles** — un lien « 6 › » vers les annonces de ce passage
 * (`/super-admin/radar?stage=all&run=<id>`, TCK-3065) —, connues, hors cible, instantanés. Tant qu'un passage est en file
 * ou en cours, la page se relit.
 */
export function PassagesDeLaCollecte() {
  const t = useTranslations('superAdmin.pages.radar.crawl');
  const tC = useTranslations('superAdmin.pages.radar.collecte.runs');
  const tSites = useTranslations('superAdmin.pages.radar.sites');
  const fmt = useFormatteurs();
  const arret = useLibelleDArret();
  const [page, setPage] = useState(1);

  const passages = useQuery<PaginatedResponse<RadarCrawlRun>, ApiError>({
    queryKey: radarKeys.crawlRuns(page),
    queryFn: () => fetchRadarCrawlRuns(page),
    staleTime: 5_000,
    refetchInterval: (query) => (query.state.data?.data.some(enCours) ? RADAR_POLL_MS : false),
  });

  const nombre = (n: number | undefined, attenue = false) => (
    <span className={(n ?? 0) === 0 && attenue ? 'text-muted-foreground' : undefined}>{fmt.nombre(n ?? 0)}</span>
  );

  const columns: DataTableColumn<RadarCrawlRun>[] = [
    {
      id: 'when',
      header: tC('when'),
      className: 'whitespace-nowrap tabular-nums text-muted-foreground',
      cell: (r) => `${fmt.jourMois(r.started_at ?? r.created_at)} ${fmt.heure(r.started_at ?? r.created_at)}`,
    },
    {
      id: 'site',
      header: t('columns.site'),
      cell: (r) => (
        <span className="whitespace-nowrap">
          {tSites(r.site)}
          <span className="block text-detail text-muted-foreground">{t(`triggers.${r.trigger}`)}</span>
        </span>
      ),
    },
    {
      id: 'issue',
      header: tC('issue'),
      className: 'min-w-48',
      cell: (r) => (
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
          <StatusBadge tone={TON_DU_PASSAGE[r.status]} label={t(`status.${r.status}`)} className="whitespace-nowrap" />
          {r.stop_reason ? <span className="text-detail text-muted-foreground">{arret(r.stop_reason)}</span> : null}
          {r.reached_end && r.stop_reason !== 'radar.crawl.end' ? (
            <span className="text-detail text-muted-foreground">{t('reachedEnd')}</span>
          ) : null}
        </span>
      ),
    },
    { id: 'pages', header: t('columns.pages'), align: 'end', className: 'tabular-nums', cell: (r) => nombre(r.pages_read) },
    { id: 'cards', header: <abbr title={tC('help.cards')} className="no-underline">{t('columns.cards')}</abbr>, align: 'end', className: 'tabular-nums', cell: (r) => nombre(r.cards_seen) },
    {
      id: 'created',
      header: t('columns.created'),
      align: 'end',
      className: 'tabular-nums',
      cell: (r) =>
        r.listings_created > 0 ? (
          <Link
            href={hrefDesAnnonces({ filtre: 'all', passage: r.id })}
            className="rounded-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            aria-label={tC('newLink', { count: r.listings_created })}
            data-testid={`radar-collecte-nouvelles-${r.id}`}
          >
            {fmt.nombre(r.listings_created)} ›
          </Link>
        ) : (
          nombre(0, true)
        ),
    },
    { id: 'known', header: t('columns.known'), align: 'end', className: 'tabular-nums text-encre-douce', cell: (r) => nombre(r.listings_known) },
    // TCK-2469 — les cartes qu'une source ciblée a laissées, aucune cible ne pouvant les retenir.
    {
      id: 'skipped',
      header: <abbr title={tC('help.skipped')} className="no-underline">{t('columns.skipped')}</abbr>,
      align: 'end',
      className: 'tabular-nums text-encre-douce',
      cell: (r) => nombre(r.cards_skipped),
    },
    {
      id: 'snapshots',
      header: <abbr title={tC('help.snapshots')} className="no-underline">{t('columns.snapshots')}</abbr>,
      align: 'end',
      className: 'tabular-nums text-encre-douce',
      cell: (r) => nombre(r.snapshots_opened),
    },
  ];

  return (
    <section aria-labelledby="radar-collecte-passages" className="space-y-2">
      <h2 id="radar-collecte-passages" className="text-detail font-semibold tracking-[0.06em] text-muted-foreground uppercase">
        {tC('heading')}
      </h2>
      <EtatDeLecture
        chargement={passages.isPending}
        erreur={passages.error}
        donnee={passages.data}
        onRetry={() => void passages.refetch()}
        quoi="liste"
        vide={passages.isSuccess && passages.data.data.length === 0}
        etatVide={<EmptyState icon={<Radar className="size-8" aria-hidden="true" />} title={t('emptyRuns')} />}
        lignesDeSquelette={4}
        classeDeLigne="h-10"
      >
        <DataTable
          // Passe de fidélité du 2026-12-03 : la maquette écrit ses en-têtes en 12 px, hors de la densité ×0,9 (comme les files d'annonceurs).
          className="[&_thead_th]:text-detail"
          caption={t('tableCaption')}
          columns={columns}
          rows={passages.data?.data ?? []}
          rowKey={(r) => r.id}
          density="compact"
          rowProps={(r) => ({ 'data-testid': `radar-collecte-passage-${r.id}` })}
        />
      </EtatDeLecture>
      <p className="text-detail text-pretty text-muted-foreground" data-testid="radar-collecte-aide-passages">{tC('help.footer')}</p>
      {passages.data && passages.data.meta.last_page > 1 ? (
        <Pagination page={passages.data.meta.current_page} lastPage={passages.data.meta.last_page} onChange={setPage} />
      ) : null}
    </section>
  );
}
