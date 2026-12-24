'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { Crosshair, Pin, Plus } from 'lucide-react';

import { EtatDeLecture } from '@/components/admin/super/briques';
import { Geste, usePeutAgir } from '@/components/admin/super/briques/Geste';
import { StatusBadge } from '@/components/console';
import { DataTable, type DataTableColumn } from '@/components/console/DataTable';
import { FilterBar } from '@/components/console/FilterBar';
import { Pagination } from '@/components/console/Pagination';
import { EmptyState } from '@/components/feedback';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { ApiError } from '@/lib/api';
import { useFormatteurs, VALEUR_ABSENTE } from '@/lib/format/useFormatteurs';
import { fetchRadarTargets, radarKeys, type RadarTargetFilters } from '@/lib/queries/radar';
import type { PaginatedResponse } from '@/types/api';
import {
  RADAR_TARGET_ORIGINS,
  RADAR_TARGET_STATUSES,
  type RadarCrawlSource,
  type RadarTarget,
  type RadarTargetOrigin,
  type RadarTargetStatus,
} from '@/types/radar';
import { useSourcesDeLaCollecte } from '../collecte/lectures';
import { PageDeLaCollecte } from '../collecte/TeteDeLaCollecte';
import { morceauxDuResume, SEPARATEUR_DU_RESUME } from './criteres';
import { EncartDemande } from './EncartDemande';
import { PanneauCible } from './PanneauCible';
import { TON_DE_LA_CIBLE } from './tons';

const ANY = '__any__';
const PER_PAGE = 25;

/** Les quatre marches de l'entonnoir d'une cible (`include=funnel`, TCK-3064), dans l'ordre. */
const MARCHES = ['found', 'reviewed', 'contacted', 'published'] as const;

/**
 * Les sites ALLUMÉS qui lisent une cible : son critère `sites` (vide = tous) croisé avec les sites allumés de
 * `crawl/sources` — la règle même d'`active_targets_reading` (TCK-3064), lue de l'autre côté.
 */
export function sitesQuiLisent(cible: RadarTarget, sources: readonly RadarCrawlSource[]): RadarCrawlSource[] {
  const voulus = cible.criteria.sites;
  return sources.filter((s) => s.enabled && (voulus.length === 0 || voulus.includes(s.site)));
}

/**
 * TCK-2469 (ADR-0087 §5) — les cibles du Radar : ce que la collecte cherche, et ce que chaque recherche rapporte.
 * TCK-3067 (audit 12, chantier E) — l'onglet « Cibles » de Collecte, sous la tête commune : la demande repliée en une
 * ligne ({@link EncartDemande}), les filtres (état, origine, côté serveur), puis une ligne par cible — nom, résumé,
 * origine (« Posée par l'équipe » / « Tirée de la demande », jamais « Opérateur »), sites allumés qui la lisent —, son
 * état et son **entonnoir** Trouvées · Relues · Contactées · Publiées.
 *
 * ⚠ Aucune garde ICI : la garde de page écarte l'opérateur sans `platform.radar.operate` avant le montage. Créer :
 * `platform.radar.publish` (`super_admin`), sous `<Geste>`. Le support voit tout, sans aucun bouton d'écriture.
 */
export function RadarCibles() {
  const t = useTranslations('superAdmin.pages.radar.targets');
  const tC = useTranslations('superAdmin.pages.radar.collecte.targets');
  const tTypes = useTranslations('property.types');
  const tSites = useTranslations('superAdmin.pages.radar.sites');
  const tFiltres = useTranslations('console.filterBar');
  const fmt = useFormatteurs();
  const ecrit = usePeutAgir('platform.radar.publish');
  const sources = useSourcesDeLaCollecte();

  const [statut, setStatut] = useState<RadarTargetStatus | ''>('');
  const [origine, setOrigine] = useState<RadarTargetOrigin | ''>('');
  const [page, setPage] = useState(1);
  const [creation, setCreation] = useState(false);
  const filtres: RadarTargetFilters = { status: statut || undefined, origin: origine || undefined, page, perPage: PER_PAGE };

  const liste = useQuery<PaginatedResponse<RadarTarget>, ApiError>({
    queryKey: radarKeys.targetList(filtres),
    queryFn: () => fetchRadarTargets(filtres),
    staleTime: 10_000,
  });

  const resume = (cible: RadarTarget) => morceauxDuResume(cible.criteria, { t, tTypes, tSites, fmt }).join(SEPARATEUR_DU_RESUME);
  const filtre = Boolean(statut || origine);
  const reinitialiser = () => {
    setStatut('');
    setOrigine('');
    setPage(1);
  };

  const optionsStatut = [
    { value: ANY, label: t('filters.anyStatus') },
    ...RADAR_TARGET_STATUSES.map((s) => ({ value: s, label: t(`status.${s}`) })),
  ];
  const optionsOrigine = [
    { value: ANY, label: t('filters.anyOrigin') },
    ...RADAR_TARGET_ORIGINS.map((o) => ({ value: o, label: t(`origin.${o}`) })),
  ];

  const lecteurs = (cible: RadarTarget) => {
    if (!sources.data) return null;
    const sites = sitesQuiLisent(cible, sources.data.data);
    return sites.length === 0 ? tC('readByNone') : tC('readBy', { sites: sites.map((s) => tSites(s.site)).join(', ') });
  };

  const origineEtSites = (cible: RadarTarget) => {
    const morceaux = [t(`origin.${cible.origin}`)];
    if (cible.origin === 'demand' && cible.demand_count !== null) morceaux.push(tC('searches', { count: cible.demand_count }));
    const lus = lecteurs(cible);
    if (lus) morceaux.push(lus);
    return (
      <span className="mt-0.5 block text-[0.6875rem] text-encre-douce" data-testid={`radar-cible-origine-${cible.id}`}>
        {morceaux.join(' · ')}
      </span>
    );
  };

  const nomEtResume = (cible: RadarTarget) => (
    <span className="block min-w-0 leading-tight">
      <span className="flex items-center gap-1.5">
        <Link
          href={`/super-admin/radar/targets/${cible.id}`}
          className="truncate rounded-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          {cible.name}
        </Link>
        {cible.pinned ? (
          <Pin className="size-3.5 shrink-0 text-muted-foreground" aria-label={t('pinned')} data-testid={`radar-cible-epinglee-${cible.id}`} />
        ) : null}
      </span>
      <span className="mt-0.5 block text-detail text-pretty text-muted-foreground">{resume(cible)}</span>
      {origineEtSites(cible)}
    </span>
  );

  const etat = (cible: RadarTarget) => (
    <StatusBadge tone={TON_DE_LA_CIBLE[cible.status]} label={t(`status.${cible.status}`)} className="whitespace-nowrap" />
  );

  const marche = (cible: RadarTarget, cle: (typeof MARCHES)[number]) => {
    const n = cible.funnel?.[cle];
    if (n === undefined) return VALEUR_ABSENTE;
    return (
      <span className={n === 0 ? 'text-muted-foreground' : cle === 'published' ? 'font-semibold text-success' : undefined}>{fmt.nombre(n)}</span>
    );
  };

  const derniere = (cible: RadarTarget) => (cible.last_matched_at ? fmt.dateTime(cible.last_matched_at) : VALEUR_ABSENTE);

  const columns: DataTableColumn<RadarTarget>[] = [
    { id: 'name', header: t('columns.name'), className: 'min-w-64', cell: nomEtResume },
    { id: 'status', header: t('columns.status'), cell: etat },
    ...MARCHES.map((cle): DataTableColumn<RadarTarget> => ({
      id: cle,
      header: tC(`funnel.${cle}`),
      align: 'end',
      className: 'whitespace-nowrap tabular-nums',
      cell: (cible) => marche(cible, cle),
    })),
    {
      id: 'last',
      header: t('columns.lastMatch'),
      align: 'end',
      className: 'whitespace-nowrap tabular-nums text-muted-foreground',
      cell: derniere,
    },
  ];

  const nouvelle = (variante: 'default' | 'outline') => (
    <Geste geste="platform.radar.publish">
      <Button type="button" variant={variante} onClick={() => setCreation(true)} data-testid={variante === 'default' ? 'radar-cibles-creer' : undefined}>
        <Plus className="size-4" aria-hidden="true" />
        {t('create')}
      </Button>
    </Geste>
  );

  return (
    <PageDeLaCollecte onglet="targets" actions={nouvelle('default')}>
      <div className="space-y-4">
        <EncartDemande />

        <FilterBar
          controlsClassName="sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-3"
          resultCount={liste.data ? tFiltres('results', { count: liste.data.meta.total }) : undefined}
          onReset={reinitialiser}
          resetLabel={tFiltres('reset')}
          resetDisabled={!filtre}
        >
          <Select
            value={statut || ANY}
            onValueChange={(suivant) => {
              setStatut(!suivant || suivant === ANY ? '' : (suivant as RadarTargetStatus));
              setPage(1);
            }}
            items={optionsStatut}
          >
            <SelectTrigger className="w-full" aria-label={t('filters.statusAria')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {optionsStatut.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select
            value={origine || ANY}
            onValueChange={(suivant) => {
              setOrigine(!suivant || suivant === ANY ? '' : (suivant as RadarTargetOrigin));
              setPage(1);
            }}
            items={optionsOrigine}
          >
            <SelectTrigger className="w-full" aria-label={t('filters.originAria')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {optionsOrigine.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </FilterBar>

        <EtatDeLecture
          chargement={liste.isPending}
          erreur={liste.error}
          donnee={liste.data}
          onRetry={() => void liste.refetch()}
          quoi="liste"
          vide={liste.isSuccess && liste.data.data.length === 0}
          lignesDeSquelette={5}
          classeDeLigne="h-14"
          etatVide={(
            <EmptyState
              icon={<Crosshair className="size-8" aria-hidden="true" />}
              title={filtre ? t('emptyFiltered.title') : t('empty.title')}
              description={filtre ? t('emptyFiltered.description') : ecrit ? t('empty.description') : t('empty.descriptionReadOnly')}
              action={!filtre ? nouvelle('outline') : undefined}
            />
          )}
        >
          <DataTable
            // Passe de fidélité du 2026-12-03 : la maquette écrit ses en-têtes en 12 px, hors de la densité ×0,9 (comme les files d'annonceurs).
            className="[&_thead_th]:text-detail"
            caption={t('tableCaption')}
            columns={columns}
            rows={liste.data?.data ?? []}
            rowKey={(cible) => cible.id}
            rowProps={(cible) => ({ 'data-testid': `radar-cible-${cible.id}` })}
            carteMobile={(cible) => (
              <div className="space-y-2" data-testid={`radar-cible-carte-${cible.id}`}>
                {nomEtResume(cible)}
                {etat(cible)}
                <p className="text-detail text-muted-foreground tabular-nums" data-testid={`radar-cible-entonnoir-${cible.id}`}>
                  {MARCHES.map((cle) => `${tC(`funnel.${cle}`)} ${cible.funnel ? fmt.nombre(cible.funnel[cle]) : VALEUR_ABSENTE}`).join(' · ')}
                </p>
              </div>
            )}
          />
        </EtatDeLecture>

        {liste.data ? (
          <Pagination page={liste.data.meta.current_page} lastPage={liste.data.meta.last_page} onChange={setPage} />
        ) : null}

        <Geste geste="platform.radar.publish">
          {/* Créée, la cible rejoint la liste (relue) : on peut en poser une autre sans quitter l'écran. */}
          <PanneauCible open={creation} onOpenChange={setCreation} />
        </Geste>
      </div>
    </PageDeLaCollecte>
  );
}
