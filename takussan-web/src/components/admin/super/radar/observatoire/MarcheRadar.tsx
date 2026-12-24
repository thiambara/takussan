'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { ArrowRight, BarChart3 } from 'lucide-react';

import { EtatDeLecture } from '@/components/admin/super/briques';
import { DataTable, type DataTableColumn } from '@/components/console/DataTable';
import { FilterBar } from '@/components/console/FilterBar';
import { EmptyState } from '@/components/feedback';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useVueDansLUrl, valeurBornee } from '@/hooks/useVueDansLUrl';
import type { ApiError } from '@/lib/api';
import { useFormatteurs, VALEUR_ABSENTE } from '@/lib/format/useFormatteurs';
import { fetchRadarDashboard, radarKeys } from '@/lib/queries/radar';
import { fetchRadarObservatory, radarObservatoireKeys } from '@/lib/queries/radar-observatoire';
import { cn } from '@/lib/utils';
import { hrefDesAnnonces, SOURCES_DISPARUES } from '../annonces/vue';
import { PartParNature } from './PartParNature';
import { RADAR_ADVERTISER_NATURES, RADAR_PROPERTY_TYPES, RADAR_SOURCE_SITES, type RadarContract, type RadarDashboardResponse } from '@/types/radar';
import type {
  RadarNeighborhoodRef,
  RadarObservatoryFilters,
  RadarObservatoryResponse,
  RadarPricePerM2Row,
  RadarSupplyGapRow,
  RadarTimeOnMarketRow,
} from '@/types/radar-observatoire';

const ANY = 'any';
/** Les lignes affichées par tableau : les groupes les plus fournis, l'API les rend déjà triés. */
const LIGNES_MAX = 30;

const CONTRATS: readonly RadarContract[] = ['rent', 'sale'];
const estContrat = (v: unknown): v is RadarContract => (CONTRATS as readonly unknown[]).includes(v);
const estType = (v: unknown): v is string => (RADAR_PROPERTY_TYPES as readonly unknown[]).includes(v);
/** `?since=` : une date `AAAA-MM-JJ`, ou rien (l'API rend 422 sur une autre forme). */
const dateDeLUrl = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);

/** L'adresse des sources disparues de biens publiés : une file des Annonces (TCK-3065, décision 6a). */
export const HREF_DES_SOURCES_DISPARUES = hrefDesAnnonces({ filtre: SOURCES_DISPARUES });

function Section({ titre, description, children }: { readonly titre: string; readonly description: string; readonly children: ReactNode }) {
  return (
    <section className="space-y-3 rounded-xl bg-card p-4 ring-1 ring-border">
      <div>
        <h2 className="font-heading text-base font-semibold text-foreground">{titre}</h2>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      {children}
    </section>
  );
}

interface ChiffreCleProps {
  readonly libelle: string;
  readonly valeur: ReactNode;
  readonly detail: ReactNode;
  readonly vide: boolean;
  readonly alerte?: boolean;
  readonly action?: ReactNode;
  readonly testid: string;
}

/** TCK-3068 — un chiffre-clé du Marché : libellé, valeur, ce qu'elle veut dire ; sans relevé, un tiret et « Pas encore de relevé ». */
function ChiffreCle({ libelle, valeur, detail, vide, alerte = false, action, testid }: ChiffreCleProps) {
  const t = useTranslations('superAdmin.pages.radar.observatory.market.keyFigures');
  return (
    <div className={cn('min-w-0 rounded-xl border border-border bg-card p-4', alerte && !vide && 'border-warning/35')} data-testid={testid}>
      <p className="text-detail text-muted-foreground">{libelle}</p>
      <p className={cn('mt-0.5 truncate font-display text-[1.375rem] leading-tight font-semibold text-foreground', vide && 'text-muted-foreground')}>
        {vide ? VALEUR_ABSENTE : valeur}
      </p>
      <p className="mt-1 text-detail text-muted-foreground">{vide ? t('none') : detail}</p>
      {!vide && action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

/**
 * TCK-2393 (ADR-0083) — le marché vu par le Radar : ce qui est suivi, les quartiers où Takussan manque d'annonces, le prix au
 * m², le temps de mise sur le marché et la part d'intermédiaires. Tout se calcule et se filtre côté API, sur les instantanés
 * anonymes.
 *
 * TCK-3068 (audit 12, chantier F, décision 6a ; maquette `console-f12-observatoire` a) — les filtres vivent dans l'adresse
 * (`?since=…&type=…&contract=…&site=…`) ; le Marché s'ouvre sur quatre chiffres-clés (où il manque le plus, médiane au m²
 * du groupe le plus fourni, durée médiane en ligne, sources disparues), puis les tableaux. « Sources disparues de biens
 * publiés » QUITTE le Marché : ce sont des biens à vérifier, une file des Annonces (`?stage=source_gone`), dont le
 * compte est celui du tableau de bord (`source_gone_online`) — le même que la file vers laquelle on renvoie.
 */
export function MarcheRadar() {
  const t = useTranslations('superAdmin.pages.radar.observatory.market');
  const tSites = useTranslations('superAdmin.pages.radar.sites');
  const tPeriodes = useTranslations('superAdmin.pages.radar.periods');
  const tContrats = useTranslations('superAdmin.pages.radar.listing.options.contracts');
  const tNature = useTranslations('superAdmin.pages.radar.listing.options.natures');
  const tTypes = useTranslations('property.types');
  const fmt = useFormatteurs();
  const { params, remplacer } = useVueDansLUrl();
  const type = params.get('type');
  const contratLu = params.get('contract');
  const filtres: RadarObservatoryFilters = {
    since: dateDeLUrl(params.get('since')),
    propertyType: estType(type) ? type : undefined,
    contract: estContrat(contratLu) ? contratLu : undefined,
    sourceSite: valeurBornee(params, 'site', RADAR_SOURCE_SITES) ?? undefined,
  };

  const marche = useQuery<RadarObservatoryResponse, ApiError>({
    queryKey: radarObservatoireKeys.market(filtres),
    queryFn: () => fetchRadarObservatory(filtres),
    staleTime: 60_000,
  });
  // Le compte du renvoi : la même lecture que les compteurs des Annonces (et la colonne de la coque), donc le même cache.
  const tableau = useQuery<RadarDashboardResponse, ApiError>({
    queryKey: radarKeys.dashboard(),
    queryFn: fetchRadarDashboard,
    staleTime: 10_000,
  });
  const sourcesDisparues = tableau.data?.data.source_gone_online;
  const data = marche.data?.data;
  // Le nombre de passages complets qui constate une disparition est réglable côté API : l'écran le lit, jamais en dur.
  const passages = { runs: marche.data?.meta.confirm_runs ?? 2 };

  const quartier = (n: RadarNeighborhoodRef | null) => (n ? (n.name ?? t('unknownNeighborhood')) : t('unmatchedNeighborhood'));
  const typeDe = (v: string | null) => (v && estType(v) ? tTypes(v) : VALEUR_ABSENTE);
  const contrat = (v: string | null) => (v && estContrat(v) ? tContrats(v) : VALEUR_ABSENTE);
  const periode = (v: string | null) =>
    v && ['daily', 'weekly', 'monthly', 'yearly'].includes(v) ? tPeriodes(v as 'daily' | 'weekly' | 'monthly' | 'yearly') : null;
  const xof = (v: number) => fmt.montant(v, 'XOF');
  const jours = (v: number | null) => (v === null ? VALEUR_ABSENTE : t('days', { count: v }));

  const colonnesEcart: DataTableColumn<RadarSupplyGapRow>[] = [
    { id: 'neighborhood', header: t('columns.neighborhood'), cell: (r) => quartier(r.neighborhood) },
    { id: 'radar', header: t('columns.radarOnline'), align: 'end', className: 'tabular-nums', cell: (r) => fmt.nombre(r.radar_online) },
    { id: 'catalog', header: t('columns.catalogPublic'), align: 'end', className: 'tabular-nums', cell: (r) => fmt.nombre(r.catalog_public) },
    {
      id: 'gap',
      header: t('columns.gap'),
      align: 'end',
      className: 'tabular-nums',
      cell: (r) => <span className={r.gap > 0 ? 'font-semibold text-primary' : 'text-muted-foreground'}>{fmt.nombre(r.gap)}</span>,
    },
  ];

  const colonnesPrix: DataTableColumn<RadarPricePerM2Row>[] = [
    { id: 'neighborhood', header: t('columns.neighborhood'), cell: (r) => quartier(r.neighborhood) },
    { id: 'type', header: t('columns.type'), cell: (r) => typeDe(r.property_type) },
    {
      id: 'contract',
      header: t('columns.contract'),
      cell: (r) => (
        <>
          {contrat(r.contract)}
          {periode(r.rent_period) ? <span className="text-muted-foreground"> {periode(r.rent_period)}</span> : null}
        </>
      ),
    },
    { id: 'listings', header: t('columns.listings'), align: 'end', className: 'tabular-nums', cell: (r) => fmt.nombre(r.listings) },
    { id: 'median', header: t('columns.median'), align: 'end', className: 'whitespace-nowrap tabular-nums', cell: (r) => <span className="font-medium">{xof(r.median_xof_per_m2)}</span> },
    {
      id: 'spread',
      header: t('columns.spread'),
      align: 'end',
      className: 'whitespace-nowrap tabular-nums text-muted-foreground',
      cell: (r) => t('range', { min: xof(r.p25_xof_per_m2), max: xof(r.p75_xof_per_m2) }),
    },
  ];

  const colonnesDuree: DataTableColumn<RadarTimeOnMarketRow>[] = [
    { id: 'neighborhood', header: t('columns.neighborhood'), cell: (r) => quartier(r.neighborhood) },
    { id: 'type', header: t('columns.type'), cell: (r) => typeDe(r.property_type) },
    { id: 'contract', header: t('columns.contract'), cell: (r) => contrat(r.contract) },
    { id: 'gone', header: t('columns.gone'), align: 'end', className: 'tabular-nums', cell: (r) => fmt.nombre(r.gone) },
    { id: 'online', header: t('columns.online'), align: 'end', className: 'tabular-nums', cell: (r) => fmt.nombre(r.online) },
    { id: 'median', header: t('columns.medianDays'), align: 'end', className: 'whitespace-nowrap tabular-nums', cell: (r) => <span className="font-medium">{jours(r.median_days)}</span> },
  ];

  const natures = data?.natures;
  const totalNatures = natures ? Object.values(natures).reduce((a, b) => a + b, 0) : 0;
  const partIntermediaires = natures && totalNatures > 0 ? natures.probable_intermediary / totalNatures : null;

  const typeOptions = [{ value: ANY, label: t('filters.anyType') }, ...RADAR_PROPERTY_TYPES.map((v) => ({ value: v, label: tTypes(v) }))];
  const contratOptions = [{ value: ANY, label: t('filters.anyContract') }, ...CONTRATS.map((v) => ({ value: v, label: tContrats(v) }))];
  const siteOptions = [{ value: ANY, label: t('filters.anySite') }, ...RADAR_SOURCE_SITES.map((v) => ({ value: v, label: tSites(v) }))];
  const vide = (titre: string) => <EmptyState title={titre} description={t('emptyHint')} />;
  const filtre = (cle: string, v: string) => remplacer({ [cle]: v === ANY ? null : v });

  // Sans aucune annonce suivie, le Marché n'a rien à dire : les chiffres-clés en tirets, puis un seul vide.
  const sansReleve = !data?.summary || data.summary.listings === 0;
  const manque = data?.supply_gap?.[0];
  // La médiane au m² d'UN groupe nommé (quartier, type, contrat, période) — le plus fourni, l'API trie déjà : une médiane
  // de médianes, ou un mélange location / vente, ne voudrait rien dire.
  const prix = data?.price_per_m2?.[0];
  const dureeMediane = data?.summary?.median_days_online ?? null;

  return (
    <div className="space-y-6">
      <FilterBar
        controlsClassName="sm:grid-cols-2 lg:grid-cols-4"
        onReset={() => remplacer({ since: null, type: null, contract: null, site: null })}
        resetLabel={t('filters.reset')}
        resetDisabled={Object.values(filtres).every((v) => v === undefined)}
      >
        <div className="space-y-1">
          <Label htmlFor="radar-observatoire-depuis">{t('filters.since')}</Label>
          <Input
            id="radar-observatoire-depuis"
            type="date"
            value={filtres.since ?? ''}
            onChange={(e) => remplacer({ since: e.target.value || null })}
          />
        </div>
        {([
          ['type', t('filters.typeAria'), typeOptions, filtres.propertyType],
          ['contract', t('filters.contractAria'), contratOptions, filtres.contract],
          ['site', t('filters.siteAria'), siteOptions, filtres.sourceSite],
        ] as const).map(([cle, aria, options, valeur]) => (
          <div key={cle} className="flex items-end">
            <Select value={valeur ?? ANY} onValueChange={(v) => filtre(cle, String(v ?? ANY))} items={[...options]}>
              <SelectTrigger className="w-full" aria-label={aria}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {options.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        ))}
      </FilterBar>

      <EtatDeLecture
        chargement={marche.isPending}
        erreur={marche.error}
        donnee={marche.data}
        onRetry={() => void marche.refetch()}
        lignesDeSquelette={4}
        classeDeLigne="h-24"
      >
        <div className="space-y-6">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="radar-marche-chiffres-cles">
            <ChiffreCle
              testid="radar-marche-cle-manque"
              libelle={t('keyFigures.gap')}
              vide={sansReleve || !manque}
              valeur={manque ? quartier(manque.neighborhood) : null}
              detail={manque ? t('keyFigures.gapDetail', { radar: manque.radar_online, catalog: manque.catalog_public }) : null}
            />
            <ChiffreCle
              testid="radar-marche-cle-prix"
              libelle={prix ? t('keyFigures.priceOf', { neighborhood: quartier(prix.neighborhood) }) : t('keyFigures.price')}
              vide={sansReleve || !prix}
              valeur={prix ? xof(prix.median_xof_per_m2) : null}
              detail={prix ? [periode(prix.rent_period), contrat(prix.contract), typeDe(prix.property_type), t('keyFigures.listings', { count: prix.listings })]
                .filter((x) => x && x !== VALEUR_ABSENTE)
                .join(' · ') : null}
            />
            <ChiffreCle
              testid="radar-marche-cle-duree"
              libelle={t('keyFigures.duration')}
              vide={sansReleve || dureeMediane === null}
              valeur={jours(dureeMediane)}
              detail={t('keyFigures.durationDetail')}
            />
            <ChiffreCle
              testid="radar-marche-cle-disparues"
              libelle={t('keyFigures.gone')}
              vide={sourcesDisparues === undefined}
              alerte={(sourcesDisparues ?? 0) > 0}
              valeur={t('keyFigures.goneValue', { count: sourcesDisparues ?? 0 })}
              detail={t('keyFigures.goneDetail')}
              action={(sourcesDisparues ?? 0) > 0 ? (
                <Link
                  href={HREF_DES_SOURCES_DISPARUES}
                  className="rounded-sm text-detail font-medium text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  {t('keyFigures.goneLink')}
                </Link>
              ) : null}
            />
          </div>

          {sansReleve ? (
            <EmptyState
              icon={<BarChart3 className="size-6" strokeWidth={1.75} aria-hidden="true" />}
              title={t('emptyHint')}
              description={t('emptyAction')}
              data-testid="radar-marche-vide"
            />
          ) : (
            <>
              {/* Ce que le relevé couvre, en une ligne : les comptes d'avant les chiffres-clés, sans leurs tuiles. */}
              <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground" data-testid="radar-observatoire-comptes">
                <li>{t('counts.listings', { count: data?.summary?.listings ?? 0 })}</li>
                <li>{t('counts.online', { count: data?.summary?.online ?? 0 })}</li>
                <li>{t('counts.gone', { count: data?.summary?.gone ?? 0 })}</li>
                <li>{t('counts.inCatalog', { count: data?.summary?.in_catalog ?? 0 })}</li>
                {partIntermediaires !== null ? (
                  <li>
                    {t('stats.intermediaries')} :{' '}
                    <span className="font-medium text-foreground">{fmt.nombre(partIntermediaires, { style: 'percent', maximumFractionDigits: 0 })}</span>
                  </li>
                ) : null}
              </ul>

              {natures ? (
                <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground" data-testid="radar-observatoire-natures">
                  {RADAR_ADVERTISER_NATURES.map((n) => (
                    <li key={n}>{t('natureLine', { nature: tNature(n), count: natures[n] ?? 0 })}</li>
                  ))}
                </ul>
              ) : null}

              {(sourcesDisparues ?? 0) > 0 ? (
                <div
                  className="flex flex-wrap items-center gap-3 rounded-xl border border-warning/30 bg-warning/[0.06] px-4 py-3 text-sm"
                  data-testid="radar-marche-renvoi-disparues"
                >
                  <p className="min-w-0 flex-1 text-foreground">
                    <strong className="font-semibold">{t('goneSources.title')}</strong> {t('goneSources.moved')}
                  </p>
                  <Link
                    href={HREF_DES_SOURCES_DISPARUES}
                    className="inline-flex items-center gap-1 rounded-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    {t('goneSources.link', { count: sourcesDisparues ?? 0 })}
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </Link>
                </div>
              ) : null}

              <Section titre={t('gap.title')} description={t('gap.description')}>
                {data?.supply_gap?.length
                  ? <DataTable caption={t('gap.title')} columns={colonnesEcart} rows={data.supply_gap.slice(0, LIGNES_MAX)} rowKey={(r: RadarSupplyGapRow) => r.neighborhood.id} density="compact" />
                  : vide(t('gap.empty'))}
              </Section>

              <Section titre={t('price.title')} description={t('price.description')}>
                {data?.price_per_m2?.length
                  ? (
                    <DataTable
                      caption={t('price.title')}
                      columns={colonnesPrix}
                      rows={data.price_per_m2.slice(0, LIGNES_MAX)}
                      rowKey={(r) => `${r.neighborhood?.id ?? 0}-${r.property_type}-${r.contract}-${r.rent_period}`}
                      density="compact"
                    />
                  )
                  : vide(t('price.empty'))}
              </Section>

              <Section titre={t('time.title')} description={t('time.description', passages)}>
                {data?.time_on_market?.length
                  ? (
                    <DataTable
                      caption={t('time.title')}
                      columns={colonnesDuree}
                      rows={data.time_on_market.slice(0, LIGNES_MAX)}
                      rowKey={(r) => `${r.neighborhood?.id ?? 0}-${r.property_type}-${r.contract}`}
                      density="compact"
                    />
                  )
                  : vide(t('time.empty'))}
              </Section>
            </>
          )}
        </div>
      </EtatDeLecture>

      {/* TCK-2431 — sa propre période et sa propre requête : les compteurs figés avant la purge, indépendants du marché. */}
      <Section titre={t('natureHistory.title')} description={t('natureHistory.description')}>
        <PartParNature />
      </Section>
    </div>
  );
}
