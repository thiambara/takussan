'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Trophy } from 'lucide-react';

import { EtatDeLecture } from '@/components/admin/super/briques';
import { usePeutAgir } from '@/components/admin/super/briques/Geste';
import { StatusBadge, type StatusTone } from '@/components/console/StatusBadge';
import { DataTable, type DataTableColumn } from '@/components/console/DataTable';
import { DebouncedSearchInput } from '@/components/console/DebouncedSearchInput';
import { Pagination } from '@/components/console/Pagination';
import { EmptyState } from '@/components/feedback';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { pageDeLUrl, useVueDansLUrl, valeurBornee } from '@/hooks/useVueDansLUrl';
import type { ApiError } from '@/lib/api';
import { useFormatteurs, VALEUR_ABSENTE } from '@/lib/format/useFormatteurs';
import { GESTE_SUPER_ADMIN } from '@/lib/navigation/inventaire-console';
import { fetchRadarRanking, radarObservatoireKeys } from '@/lib/queries/radar-observatoire';
import type { PaginatedResponse } from '@/types/api';
import { RADAR_ADVERTISER_NATURES, type RadarAdvertiserNature } from '@/types/radar';
import type { RadarPipelineStage, RadarRankingFilters, RadarRankingRow } from '@/types/radar-observatoire';

const PER_PAGE = 25;
const ANY = 'any';

const TON_PISTE: Record<RadarPipelineStage, StatusTone> = {
  prospect: 'neutral',
  contacted: 'info',
  account: 'info',
  upgrade_pending: 'attention',
  agency: 'success',
  do_not_contact: 'danger',
};

// TCK-3068 — la nature sous le nom (maquette : agence en marque, intermédiaire en accent, le reste neutre).
const TON_NATURE: Record<RadarAdvertiserNature, StatusTone> = {
  agency: 'primary',
  probable_intermediary: 'info',
  probable_owner: 'neutral',
  unknown: 'neutral',
};

/** Un compte existe, la nature dit « agence » ou « intermédiaire », et aucune demande : la piste à proposer. */
const aProposer = (r: RadarRankingRow) =>
  r.pipeline === 'account' && (r.nature === 'agency' || r.nature === 'probable_intermediary');

/**
 * TCK-3068 — la piste « À proposer : passage en agence » mène à un geste : « Voir le compte › » au `super_admin`, la
 * mention seule à tout autre niveau. **Tranché à la rédaction** : le lien suit la maquette (sentinelle `super_admin`),
 * bien que le `support` porte `platform.users.view` (ADR-0047) ; l'élargir est une décision du porteur.
 */
function PisteAProposer({ ligne }: { readonly ligne: RadarRankingRow }) {
  const t = useTranslations('superAdmin.pages.radar.observatory.ranking');
  const lien = usePeutAgir(GESTE_SUPER_ADMIN) && typeof ligne.user_id === 'number';
  return (
    <span className="mt-1 block leading-tight">
      <span className="block text-detail font-medium text-foreground">{t('proposeUpgrade')}</span>
      {lien ? (
        <Link
          href={`/super-admin/users/${ligne.user_id}`}
          className="rounded-sm text-detail font-medium text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          data-testid={`radar-classement-compte-${ligne.id}`}
        >
          {t('seeAccount')}
        </Link>
      ) : (
        <span className="block text-detail text-muted-foreground">{t('leadForSales')}</span>
      )}
    </span>
  );
}

/**
 * TCK-2393 — le classement des annonceurs : par volume d'annonces vivantes, avec leurs quartiers, leurs gammes de prix, leurs
 * sites, leur nature présumée et la piste commerciale jusqu'à la demande de passage en agence. Tri et filtres par l'API.
 * TCK-3068 — recherche, nature et page dans l'adresse (`?q=…&nature=…&page=…`) ; le nom mène à la fiche de l'annonceur ;
 * quartiers et prix tronqués : la table tient à 1280 sans défilement horizontal.
 */
export function ClassementAnnonceurs() {
  const t = useTranslations('superAdmin.pages.radar.observatory.ranking');
  const tNature = useTranslations('superAdmin.pages.radar.listing.options.natures');
  const tSites = useTranslations('superAdmin.pages.radar.sites');
  const tContrats = useTranslations('superAdmin.pages.radar.listing.options.contracts');
  const fmt = useFormatteurs();
  const { params, remplacer } = useVueDansLUrl();
  const nature = valeurBornee(params, 'nature', RADAR_ADVERTISER_NATURES);
  const recherche = params.get('q')?.trim() ?? '';
  const page = pageDeLUrl(params);

  const filters: RadarRankingFilters = { nature: nature ?? undefined, search: recherche || undefined, page, perPage: PER_PAGE };
  const liste = useQuery<PaginatedResponse<RadarRankingRow>, ApiError>({
    queryKey: radarObservatoireKeys.ranking(filters),
    queryFn: () => fetchRadarRanking(filters),
    staleTime: 30_000,
  });

  const rangDe = (index: number) => ((liste.data?.meta.current_page ?? 1) - 1) * PER_PAGE + index + 1;
  const lignes = liste.data?.data ?? [];

  const colonnes: DataTableColumn<RadarRankingRow>[] = [
    {
      id: 'rank',
      header: t('columns.rank'),
      className: 'w-10 font-display text-[0.9375rem] font-semibold tabular-nums text-muted-foreground',
      cell: (r) => rangDe(lignes.indexOf(r)),
    },
    {
      id: 'name',
      header: t('columns.name'),
      className: 'min-w-40',
      cell: (r) => (
        <span className="block leading-tight">
          <Link
            href={`/super-admin/radar/advertisers/${r.id}`}
            className="block truncate rounded-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            {r.display_name || t('unnamed')}
          </Link>
          {r.nature ? <StatusBadge className="mt-0.5" tone={TON_NATURE[r.nature]} label={tNature(r.nature)} /> : null}
        </span>
      ),
    },
    {
      id: 'listings',
      header: t('columns.listings'),
      align: 'end',
      className: 'whitespace-nowrap tabular-nums',
      cell: (r) => (
        <span className="block leading-tight">
          <span className="block font-semibold">{fmt.nombre(r.listings_count)}</span>
          <span className="block text-detail lg:text-legende text-muted-foreground">{t('publishedOf', { count: r.published_count })}</span>
        </span>
      ),
    },
    {
      id: 'neighborhoods',
      header: t('columns.neighborhoodsSites'),
      className: 'w-44 max-w-44',
      cell: (r) => {
        // Maquette : deux quartiers au plus en toutes lettres ; au-delà, le premier et « et N autres » (la ligne tient à 1280).
        const noms = r.top_neighborhoods.map((n) => n.name ?? t('unknownNeighborhood'));
        const montres = r.neighborhoods_count > 2 ? noms.slice(0, 1) : noms;
        const reste = r.neighborhoods_count - montres.length;
        const quartiers = montres.length === 0 ? VALEUR_ABSENTE : montres.join(', ');
        const sites = r.sites.length === 0 ? VALEUR_ABSENTE : r.sites.map((s) => tSites(s)).join(' · ');
        return (
          <span className="block leading-tight">
            <span className="block truncate text-sm lg:text-ui" title={quartiers}>
              {quartiers}
              {reste > 0 ? <span className="text-muted-foreground"> {t('moreNeighborhoods', { count: reste })}</span> : null}
            </span>
            <span className="block truncate text-detail lg:text-legende text-muted-foreground">{sites}</span>
          </span>
        );
      },
    },
    {
      id: 'prices',
      header: t('columns.prices'),
      className: 'w-48 max-w-48 tabular-nums',
      cell: (r) => {
        const gammes = Object.entries(r.price_ranges);
        if (gammes.length === 0) return VALEUR_ABSENTE;
        return (
          <ul className="space-y-0.5 text-detail lg:text-ui">
            {gammes.map(([contrat, g]) => (
              <li key={contrat} className="truncate">
                <span className="text-muted-foreground">{contrat === 'rent' || contrat === 'sale' ? tContrats(contrat) : t('unknownContract')} </span>
                {g && g.min === g.max ? fmt.montant(g.min, 'XOF') : t('range', { min: fmt.montant(g?.min, 'XOF'), max: fmt.montant(g?.max, 'XOF') })}
              </li>
            ))}
          </ul>
        );
      },
    },
    {
      id: 'pipeline',
      header: t('columns.pipeline'),
      className: 'w-52',
      cell: (r) => (
        <>
          <StatusBadge tone={TON_PISTE[r.pipeline]} label={t(`pipeline.${r.pipeline}`)} />
          {aProposer(r) ? <PisteAProposer ligne={r} /> : null}
        </>
      ),
    },
  ];

  const natureOptions = [
    { value: ANY, label: t('filters.anyShort') },
    ...RADAR_ADVERTISER_NATURES.map((n) => ({ value: n, label: tNature(n) })),
  ];

  return (
    <div className="space-y-4">
      {/* Clôture du 2026-12-04 (maquette `ClassementAnnonceurs`) — une ligne de filtres compacte, comme la liste des annonces :
          la recherche, « Nature Toutes ▾ », puis à droite le classement, le compte et « Réinitialiser ». */}
      <div className="flex flex-wrap items-center gap-2" data-testid="radar-observatoire-filtres">
        <DebouncedSearchInput
          value={recherche}
          onCommit={(v) => remplacer({ q: v.trim() || null, page: null })}
          placeholder={t('filters.searchPlaceholder')}
          aria-label={t('filters.searchLabel')}
          className="w-56 max-md:w-full"
        />
        <Select
          value={nature ?? ANY}
          onValueChange={(v) => remplacer({ nature: v === ANY ? null : String(v), page: null })}
          items={natureOptions}
        >
          <SelectTrigger size="sm" className="flex-none gap-1.5 bg-card px-2.5 text-ui" aria-label={t('filters.natureAria')}>
            <span className="text-muted-foreground">{t('filters.nature')}</span>
            <SelectValue className="font-medium" />
          </SelectTrigger>
          <SelectContent>
            {natureOptions.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
          </SelectContent>
        </Select>
        <span className="ml-auto flex flex-none flex-wrap items-center gap-3 text-detail text-muted-foreground">
          <span>{t('sortedBy')}</span>
          {liste.data ? <span className="tabular-nums">{t('results', { count: liste.data.meta.total })}</span> : null}
          {nature === null && recherche === '' ? null : (
            <button
              type="button"
              onClick={() => remplacer({ q: null, nature: null, page: null })}
              className="rounded-sm font-medium text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
            >
              {t('filters.reset')}
            </button>
          )}
        </span>
      </div>
      <EtatDeLecture
        chargement={liste.isPending}
        erreur={liste.error}
        donnee={liste.data}
        onRetry={() => void liste.refetch()}
        quoi="liste"
        lignesDeSquelette={6}
        classeDeLigne="h-14"
        vide={lignes.length === 0}
        etatVide={(
          <EmptyState
            icon={<Trophy className="size-8" aria-hidden="true" />}
            title={t('empty.title')}
            description={t('empty.description')}
            data-testid="radar-classement-vide"
          />
        )}
      >
        <DataTable
          // Passe de fidélité du 2026-12-03 : la maquette écrit ses en-têtes en 12 px, hors de la densité ×0,9 (comme les files d'annonceurs).
          className="[&_thead_th]:text-detail"
          caption={t('tableCaption')}
          columns={colonnes}
          rows={lignes}
          rowKey={(r) => r.id}
          rowProps={(r) => ({ 'data-testid': `radar-classement-${r.id}` })}
        />
      </EtatDeLecture>
      {liste.data ? (
        <Pagination page={liste.data.meta.current_page} lastPage={liste.data.meta.last_page} onChange={(n) => remplacer({ page: n })} />
      ) : null}
    </div>
  );
}
