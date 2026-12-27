'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { ClipboardPaste, MessageSquareReply, SearchX, UsersRound } from 'lucide-react';

import { PageDeConsole } from '@/components/admin/super/briques';
import { ReserveeDeLaPage } from '@/components/admin/super/briques/GardeDePageDeConsole';
import { usePeutAgir } from '@/components/admin/super/briques/Geste';
import { ONGLETS_DE_PAGE } from '@/components/console/PageHeader';
import { DebouncedSearchInput } from '@/components/console/DebouncedSearchInput';
import { Pagination } from '@/components/console/Pagination';
import { EmptyState } from '@/components/feedback';
import { Button } from '@/components/ui/button';
import { useVueDansLUrl } from '@/hooks/useVueDansLUrl';
import type { ApiError } from '@/lib/api';
import { routeDeConsole } from '@/lib/navigation/inventaire-console';
import {
  fetchRadarAdvertiserQueueCounts,
  fetchRadarAdvertisers,
  fetchRadarDashboard,
  radarKeys,
  type RadarAdvertiserFilters,
} from '@/lib/queries/radar';
import { cn } from '@/lib/utils';
import type { PaginatedResponse } from '@/types/api';
import {
  RADAR_ADVERTISER_QUEUES,
  type RadarAdvertiserQueue,
  type RadarAdvertiserQueueCountsResponse,
  type RadarAdvertiserRow,
  type RadarDashboardResponse,
} from '@/types/radar';

import { RadarIntakeSheet } from '../RadarIntakeSheet';
import { CHEMIN_DES_FILES, FILE_DE_REPLI, fileDOuverture, PAR_PAGE_DES_FILES, requeteDesFiles, vueDesFiles } from './files';
import { CartesDeLaFile, TableDeLaFile } from './TablesDesFiles';

const PER_PAGE = PAR_PAGE_DES_FILES;

/**
 * TCK-3061 (audit 12, chantier A, décisions 1a, 3a, 5a ; maquette `console-f12-annonceurs` a) — les files du
 * démarchage : six onglets COMPTÉS (`queue-counts`, jamais la longueur de la page), « Réponses à lire » en tête et en
 * ambre, une table par file, la file, la recherche et la page dans l'adresse (`?queue=&q=&page=`), chaque ligne vers
 * la fiche avec `?queue=`. Au téléphone : des cartes, et « Coller une annonce » en bas d'écran.
 *
 * La garde est ICI, avant toute lecture : sans `platform.radar.operate`, « Réservé » et aucune requête du Radar —
 * même si la coque, ou la garde serveur de la page, ne l'avaient pas écarté.
 */
export function RadarAdvertiserList() {
  const autorise = usePeutAgir('platform.radar.operate');
  if (!autorise) return <ReserveeDeLaPage page={routeDeConsole(CHEMIN_DES_FILES)!} />;
  return <FilesDesAnnonceurs />;
}

function FilesDesAnnonceurs() {
  const t = useTranslations('superAdmin.pages.radar.advertisers');
  const { params, remplacer } = useVueDansLUrl();
  const vue = vueDesFiles(params);
  const [saisie, setSaisie] = useState(false);

  const comptes = useQuery<RadarAdvertiserQueueCountsResponse, ApiError>({
    queryKey: radarKeys.advertiserQueueCounts(),
    queryFn: fetchRadarAdvertiserQueueCounts,
    staleTime: 10_000,
  });
  // Le pied du téléphone (« Aussi : 4 annonces à relire · 5 relances dues ») : la même clé que la coque, aucun appel de plus.
  const tableau = useQuery<RadarDashboardResponse, ApiError>({
    queryKey: radarKeys.dashboard(),
    queryFn: fetchRadarDashboard,
    staleTime: 10_000,
  });

  /*
   * Sans `queue` dans l'adresse : « Réponses à lire » s'il y en a, sinon « À contacter » — choisie UNE fois, à la
   * première lecture des comptes (une relecture ne fait pas changer l'onglet sous l'opérateur). Comptes en échec : le
   * repli. La liste attend ce choix : elle ne lit pas une file pour en lire une autre aussitôt après.
   */
  const [ouverture, setOuverture] = useState<RadarAdvertiserQueue | null>(null);
  if (vue.file === null && ouverture === null && (comptes.isSuccess || comptes.isError)) {
    setOuverture(comptes.isSuccess ? fileDOuverture(comptes.data.data) : FILE_DE_REPLI);
  }
  const file = vue.file ?? ouverture;

  const filtres: RadarAdvertiserFilters = { queue: file ?? FILE_DE_REPLI, search: vue.recherche || undefined, page: vue.page, perPage: PER_PAGE };
  const liste = useQuery<PaginatedResponse<RadarAdvertiserRow>, ApiError>({
    queryKey: radarKeys.advertiserList(filtres),
    queryFn: () => fetchRadarAdvertisers(filtres),
    enabled: file !== null,
    staleTime: 10_000,
  });

  const lignes = liste.data?.data ?? [];
  const compteDe = (q: RadarAdvertiserQueue) => comptes.data?.data[q];

  const onglets = (
    <nav
      aria-label={t('tabsAria')}
      data-testid="radar-files-onglets"
      {...ONGLETS_DE_PAGE}
      // Clôture du 2026-12-04 — au téléphone, les puces à y 72 comme la maquette : la racine collante de `PageHeader`
      // porte déjà 8 px au-dessus (ADR-0142, « coque gelée ») ; 4 px ici, et non 12 (elles tombaient à y 80).
      className="-mx-4 flex gap-2 overflow-x-auto px-4 pt-1 pb-3 [scrollbar-width:none] max-md:bg-background md:mx-0 md:gap-5 md:border-b md:border-border md:px-0 md:py-0 lg:gap-6"
    >
      {RADAR_ADVERTISER_QUEUES.map((q) => {
        const actif = q === file;
        const n = compteDe(q);
        return (
          <Link
            key={q}
            href={requeteDesFiles({ file: q, recherche: vue.recherche }) || '?'}
            aria-current={actif ? 'page' : undefined}
            data-file={q}
            className={cn(
              // Maquette : 14 px, compte de 18 px en 11 px — en `rem` arbitraire, que la densité ×0,9 du bureau ne réduit pas.
              'relative inline-flex h-10 flex-none items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium max-md:leading-normal whitespace-nowrap outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring md:h-11 md:rounded-sm md:border-0 md:px-0 lg:h-auto lg:pb-3 lg:text-[0.875rem] lg:leading-normal',
              // Au téléphone, des puces (la file active en encre pleine) ; une file vide n'y paraît pas, sauf ouverte.
              actif
                ? 'border-foreground bg-foreground text-background md:bg-transparent md:text-foreground md:after:absolute md:after:inset-x-0 md:after:-bottom-px md:after:h-0.5 md:after:bg-primary'
                : 'border-border bg-card text-foreground hover:text-foreground md:bg-transparent md:text-muted-foreground',
              n === 0 && !actif && 'max-md:hidden',
            )}
          >
            {t(`tabs.${q}`)}
            {n !== undefined ? (
              <span
                data-testid={`radar-compte-${q}`}
                className={cn(
                  'inline-flex h-[1.125rem] min-w-[1.125rem] items-center justify-center rounded-full px-1.5 text-[0.6875rem] leading-none font-semibold tabular-nums',
                  q === 'replied' && n > 0
                    ? 'bg-warning text-warning-foreground'
                    : n === 0
                      ? 'bg-foreground/[0.06] text-muted-foreground'
                      : actif
                        ? 'bg-primary/12 text-primary-deep md:bg-primary md:text-primary-foreground'
                        : 'bg-primary/12 text-primary-deep',
                )}
              >
                <span aria-hidden="true">{n}</span>
                <span className="sr-only">{t('tabCount', { count: n })}</span>
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );

  const vide = vue.recherche ? 'search' : (file ?? FILE_DE_REPLI);
  const etatVide = (
    <EmptyState
      icon={
        vue.recherche ? (
          <SearchX className="size-6" aria-hidden="true" />
        ) : file === 'replied' ? (
          <MessageSquareReply className="size-6" aria-hidden="true" />
        ) : (
          <UsersRound className="size-6" aria-hidden="true" />
        )
      }
      title={t(`empty.${vide}.title`)}
      description={t(`empty.${vide}.description`)}
      data-testid="radar-annonceurs-vide"
    />
  );

  const aRelire = tableau.data?.data.stages?.extracted;
  const relancesDues = tableau.data?.data.follow_ups_due;

  return (
    <>
      <PageDeConsole
        title={t('title')}
        description={t('subtitle')}
        actions={
          <DebouncedSearchInput
            value={vue.recherche}
            onCommit={(suivante) => remplacer({ queue: file, q: suivante || null, page: null })}
            placeholder={t('search.placeholder')}
            aria-label={t('search.label')}
            busy={liste.isFetching}
            className="w-full md:w-[15rem]"
          />
        }
        sousNavigation={onglets}
        // Au téléphone (5a), la coque titre la page : ni titre, ni sous-titre, ni recherche — les files en puces, puis les cartes.
        className="max-md:pb-24 max-md:[&>div>header]:hidden"
        lecture={{
          chargement: file === null || liste.isPending,
          erreur: liste.error,
          donnee: liste.data,
          onRetry: () => void liste.refetch(),
          quoi: 'liste',
          vide: liste.isSuccess && lignes.length === 0,
          etatVide,
          lignesDeSquelette: 6,
          classeDeLigne: 'h-10',
        }}
      >
        <div className="space-y-3">
          {file && !vue.recherche ? (
            <p className="text-ui text-muted-foreground max-md:hidden" data-testid="radar-note-de-file">
              {t(`notes.${file}`)}
            </p>
          ) : null}
          {file ? (
            <>
              <TableDeLaFile file={file} lignes={lignes} />
              <CartesDeLaFile file={file} lignes={lignes} />
            </>
          ) : null}
          {liste.data && liste.data.meta.last_page > 1 ? (
            <Pagination page={liste.data.meta.current_page} lastPage={liste.data.meta.last_page} onChange={(n) => remplacer({ queue: file, page: n })} />
          ) : null}
          {aRelire !== undefined && relancesDues !== undefined ? (
            <p className="pt-1 text-center text-sm text-muted-foreground md:hidden" data-testid="radar-aussi">
              {t('also', { toReview: aRelire, followUps: relancesDues })}
            </p>
          ) : null}
        </div>
      </PageDeConsole>
      {/* 5a — la saisie rapide d'une annonce, en bouton plein au bas de l'écran du téléphone (hors de la lecture : là
          aussi quand la file est vide). */}
      <div className="fixed inset-x-0 bottom-[var(--barre-onglets-hauteur)] z-20 border-t border-border bg-card px-4 py-3 md:hidden">
        <Button type="button" variant="outline" className="h-11 w-full rounded-md px-4 text-[0.9375rem]" onClick={() => setSaisie(true)}>
          <ClipboardPaste className="size-4" aria-hidden="true" />
          {t('pasteListing')}
        </Button>
      </div>
      <RadarIntakeSheet open={saisie} onOpenChange={setSaisie} />
    </>
  );
}
