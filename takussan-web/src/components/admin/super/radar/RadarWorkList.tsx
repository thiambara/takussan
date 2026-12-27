'use client';

import Link from 'next/link';
import { useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { ArrowDownUp, ExternalLink, SearchX, X } from 'lucide-react';

import { StatusBadge, type StatusTone } from '@/components/console/StatusBadge';
import { DebouncedSearchInput } from '@/components/console/DebouncedSearchInput';
import { Pagination } from '@/components/console/Pagination';
import { EmptyState } from '@/components/feedback';
import { buttonVariants } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useVueDansLUrl } from '@/hooks/useVueDansLUrl';
import type { ApiError } from '@/lib/api';
import { useFormatteurs, VALEUR_ABSENTE } from '@/lib/format/useFormatteurs';
import { comparerMontantsIa, equivalentXofIa, formaterMontantIa } from '@/lib/format/montant-ia';
import { formaterTelephone } from '@/lib/phone';
import {
  fetchRadarDashboard,
  fetchRadarListings,
  fetchRadarTargetNames,
  RADAR_POLL_MS,
  radarKeys,
  type RadarListingFilters,
} from '@/lib/queries/radar';
import { cn } from '@/lib/utils';
import type { PaginatedResponse } from '@/types/api';
import {
  RADAR_LISTING_STAGES,
  RADAR_SOURCE_SITES,
  type RadarDashboardResponse,
  type RadarListingRow,
  type RadarListingStage,
} from '@/types/radar';

import {
  estVueParDefaut,
  hrefDeLaFicheAnnonce,
  SOURCES_DISPARUES,
  TOUTES_LES_ETAPES,
  triDeLaVue,
  VUE_PAR_DEFAUT,
  vueDesAnnonces,
  type FiltreDesAnnonces,
  type VueDesAnnonces,
} from './annonces/vue';
import { MOTIFS_ATTENTE_COURTE, MOTIFS_RADAR, suggereTexteOuCaptures } from './codes-radar';

const T = 'superAdmin.pages.radar.annonces';
const PER_PAGE = 25;
const TOUS = '__tous__';
/** Tant qu'une annonce attend son extraction, la liste et les compteurs se relisent à ce rythme. */
export { RADAR_POLL_MS };

export const STAGE_TONE: Record<RadarListingStage, StatusTone> = {
  captured: 'neutral',
  extracted: 'attention',
  reviewed: 'info',
  contacted: 'info',
  consented: 'success',
  published: 'success',
  extraction_failed: 'danger',
  duplicate: 'neutral',
  discarded: 'neutral',
  refused: 'neutral',
  do_not_contact: 'neutral',
  purged: 'neutral',
};

/**
 * Une extraction TOURNE (et vaut d'être relue) : `captured` sans motif, ou avec un motif d'attente
 * courte ({@link MOTIFS_ATTENTE_COURTE} : lecture différée de quelques secondes, nouvelle tentative
 * dans la minute). Avec un autre motif, l'annonce est garée — plafond, coupe-circuit, panne — et
 * attend des minutes ou des heures : la relire toutes les 10 s ne montrerait rien.
 */
const enExtraction = (row: RadarListingRow) =>
  row.stage === 'captured' && (row.stage_reason === null || MOTIFS_ATTENTE_COURTE.has(row.stage_reason));

/** Le tableau de bord voit une extraction qui tourne : des `captured` sans motif (le motif range dans `pending_extraction`). */
const extractionQuiTourne = (d: RadarDashboardResponse['data'] | undefined) => (d ? d.stages.captured - d.pending_extraction > 0 : false);

const estSiteConnu = (valeur: string): valeur is (typeof RADAR_SOURCE_SITES)[number] =>
  (RADAR_SOURCE_SITES as readonly string[]).includes(valeur);

const PERIODES = ['daily', 'weekly', 'monthly', 'yearly'] as const;
type Periode = (typeof PERIODES)[number];
const estPeriode = (valeur: unknown): valeur is Periode => PERIODES.includes(valeur as Periode);

/** L'ordre des étapes dans la liste « Étape » : le parcours, puis ce qui en sort. */
const FILTRES_DE_LA_LISTE: readonly FiltreDesAnnonces[] = [
  'extracted',
  'reviewed',
  'contacted',
  'consented',
  'published',
  'extraction_failed',
  SOURCES_DISPARUES,
  'captured',
  ...RADAR_LISTING_STAGES.filter((s) => !['extracted', 'reviewed', 'contacted', 'consented', 'published', 'extraction_failed', 'captured'].includes(s)),
  TOUTES_LES_ETAPES,
];

/** La clé du tri affiché (`tri.*`, `triCourt.*`). */
const cleDuTri = (filtre: FiltreDesAnnonces) =>
  ({ created_at: 'ancienne', '-created_at': 'recente', '-source_gone_at': 'disparition' })[triDeLaVue(filtre)];

/** Les filtres de la requête d'une vue (sparse fieldsets et annonceur compris). */
export function filtresDeLaVue(vue: VueDesAnnonces): RadarListingFilters {
  const etape = vue.filtre === SOURCES_DISPARUES || vue.filtre === TOUTES_LES_ETAPES ? undefined : vue.filtre;
  return {
    stage: etape,
    sourceGone: vue.filtre === SOURCES_DISPARUES || undefined,
    search: vue.recherche || undefined,
    sourceSite: vue.site ?? undefined,
    targetId: vue.cible ?? undefined,
    runId: vue.passage ?? undefined,
    sort: triDeLaVue(vue.filtre),
    withAdvertiser: true,
    page: vue.page,
    perPage: PER_PAGE,
  };
}

export interface AnnoncesDuRadar {
  readonly vue: VueDesAnnonces;
  /** Change la vue ; tout changement autre que la page ramène à la page 1. */
  readonly changer: (changements: Partial<VueDesAnnonces>) => void;
  readonly liste: UseQueryResult<PaginatedResponse<RadarListingRow>, ApiError>;
  readonly tableau: UseQueryResult<RadarDashboardResponse, ApiError>;
}

/**
 * TCK-3065 — la vue de l'adresse ({@link vueDesAnnonces}), la liste et les compteurs. Tant qu'une extraction tourne —
 * vue dans la liste ({@link enExtraction}) ou dans les compteurs ({@link extractionQuiTourne}, pour la file « À relire »
 * qui n'en montre aucune) —, les deux se relisent toutes les {@link RADAR_POLL_MS} ms, et s'arrêtent d'eux-mêmes ensuite.
 */
export function useAnnoncesDuRadar(): AnnoncesDuRadar {
  const { params, remplacer } = useVueDansLUrl();
  const vue = vueDesAnnonces(params);
  const filtres = filtresDeLaVue(vue);

  const changer = (changements: Partial<VueDesAnnonces>) => {
    const suite = { ...vue, ...changements, page: changements.page ?? 1 };
    remplacer({
      stage: suite.filtre === VUE_PAR_DEFAUT.filtre ? null : suite.filtre,
      q: suite.recherche || null,
      site: suite.site,
      target: suite.cible,
      run: suite.passage,
      page: suite.page,
    });
  };

  // Les deux lectures relisent sur le MÊME signal ; chacune lit l'autre dans le cache (aucun ordre de déclaration).
  const client = useQueryClient();
  const tourne = () =>
    (client.getQueryData<PaginatedResponse<RadarListingRow>>(radarKeys.list(filtres))?.data.some(enExtraction) ?? false)
    || extractionQuiTourne(client.getQueryData<RadarDashboardResponse>(radarKeys.dashboard())?.data);
  const tableau = useQuery<RadarDashboardResponse, ApiError>({
    queryKey: radarKeys.dashboard(),
    queryFn: fetchRadarDashboard,
    staleTime: 10_000,
    refetchInterval: () => (tourne() ? RADAR_POLL_MS : false),
  });
  const liste = useQuery<PaginatedResponse<RadarListingRow>, ApiError>({
    queryKey: radarKeys.list(filtres),
    queryFn: () => fetchRadarListings(filtres),
    staleTime: 10_000,
    refetchInterval: () => (tourne() ? RADAR_POLL_MS : false),
  });

  return { vue, changer, liste, tableau };
}

/** L'âge d'un instant, à la minute : « il y a 2 h », « hier », « il y a 4 j ». TCK-3066 : la tête de la fiche le relit. */
export function useAge() {
  const t = useTranslations(`${T}.age`);
  return (iso: string | null | undefined): string => {
    if (!iso) return VALEUR_ABSENTE;
    const minutes = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000));
    if (minutes < 60) return t('min', { n: Math.max(1, minutes) });
    const heures = Math.floor(minutes / 60);
    if (heures < 24) return t('h', { n: heures });
    const jours = Math.floor(heures / 24);
    return jours === 1 ? t('hier') : t('j', { n: jours });
  };
}

function useLibelleDuSite() {
  const tRadar = useTranslations('superAdmin.pages.radar');
  return (site: string) => (estSiteConnu(site) ? tRadar(`sites.${site}`) : site);
}

/* ──────────────────────────────────────────── Filtres ──────────────────────────────────────────── */

function ListeCompacte({
  libelle,
  valeur,
  options,
  onChange,
  testId,
}: {
  readonly libelle: string;
  readonly valeur: string;
  readonly options: readonly { readonly value: string; readonly label: string }[];
  readonly onChange: (valeur: string) => void;
  readonly testId: string;
}) {
  return (
    <Select value={valeur} onValueChange={(v) => onChange((v as string | null) ?? TOUS)} items={options}>
      <SelectTrigger size="sm" className="flex-none gap-1.5 bg-card px-2.5 text-[0.8125rem]" aria-label={libelle} data-testid={testId}>
        <span className="text-muted-foreground">{libelle}</span>
        <SelectValue className="font-medium" />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function FiltresDesAnnonces({ annonces, total }: { readonly annonces: AnnoncesDuRadar; readonly total: number | undefined }) {
  const t = useTranslations(T);
  const tBarre = useTranslations('console.filterBar');
  const libelleDuSite = useLibelleDuSite();
  const { vue, changer } = annonces;
  const cibles = useQuery({ queryKey: radarKeys.targetNames(), queryFn: fetchRadarTargetNames, staleTime: 60_000 });

  return (
    <div className="flex flex-wrap items-center gap-2 max-md:hidden" data-testid="radar-filtres">
      <ListeCompacte
        testId="radar-filtre-etape"
        libelle={t('etape')}
        valeur={vue.filtre}
        options={FILTRES_DE_LA_LISTE.map((f) => ({ value: f, label: t(`filtres.${f}`) }))}
        onChange={(f) => changer({ filtre: f as FiltreDesAnnonces })}
      />
      <ListeCompacte
        testId="radar-filtre-site"
        libelle={t('site')}
        valeur={vue.site ?? TOUS}
        options={[{ value: TOUS, label: t('tous') }, ...RADAR_SOURCE_SITES.map((s) => ({ value: s, label: libelleDuSite(s) }))]}
        onChange={(s) => changer({ site: s === TOUS ? null : (s as VueDesAnnonces['site']) })}
      />
      <ListeCompacte
        testId="radar-filtre-cible"
        libelle={t('cible')}
        valeur={vue.cible ? String(vue.cible) : TOUS}
        options={[
          { value: TOUS, label: t('toutes') },
          ...(cibles.data?.data ?? []).map((c) => ({ value: String(c.id), label: c.name })),
          // Une cible de l'adresse hors de la première page des noms reste lisible : son numéro.
          ...(vue.cible && !cibles.data?.data.some((c) => c.id === vue.cible) ? [{ value: String(vue.cible), label: `#${vue.cible}` }] : []),
        ]}
        onChange={(c) => changer({ cible: c === TOUS ? null : Number(c) })}
      />
      <DebouncedSearchInput
        value={vue.recherche}
        onCommit={(q) => changer({ recherche: q.trim() })}
        placeholder={t('recherche.placeholder')}
        aria-label={t('recherche.label')}
        busy={annonces.liste.isFetching}
        className="w-[13.75rem]"
      />
      {vue.passage ? (
        <button
          type="button"
          onClick={() => changer({ passage: null })}
          aria-label={t('passageRetirer', { id: vue.passage })}
          data-testid="radar-puce-passage"
          className="inline-flex h-[1.875rem] flex-none items-center gap-1.5 rounded-full border border-border bg-card px-3 text-[0.8125rem] font-medium outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
        >
          {t('passage', { id: vue.passage })}
          <X className="size-3.5 text-muted-foreground" aria-hidden="true" />
        </button>
      ) : null}
      <span className="ml-auto flex flex-none items-center gap-3 text-detail text-muted-foreground">
        {total !== undefined ? <span className="tabular-nums" data-testid="radar-resultats">{tBarre('results', { count: total })}</span> : null}
        <span className="inline-flex items-center gap-1" data-testid="radar-tri">
          <ArrowDownUp className="size-3.5" aria-hidden="true" />
          {t(`tri.${cleDuTri(vue.filtre)}`)}
        </span>
        {estVueParDefaut(vue) ? null : (
          <button
            type="button"
            onClick={() => changer(VUE_PAR_DEFAUT)}
            className="rounded-sm font-medium text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
          >
            {tBarre('reset')}
          </button>
        )}
      </span>
    </div>
  );
}

/* ──────────────────────────────────────────── Cellules ──────────────────────────────────────────── */

function Annonceur({ ligne }: { readonly ligne: RadarListingRow }) {
  const t = useTranslations(T);
  const a = ligne.advertiser;
  if (!a) return <span className="text-muted-foreground">{t('aucunNumero')}</span>;
  const nom = a.display_name || (a.phone ? formaterTelephone(a.phone) : `#${a.id}`);
  return (
    <Link
      href={`/super-admin/radar/advertisers/${a.id}`}
      className="block truncate rounded-sm text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
      title={a.listings_count !== undefined ? `${nom} · ${t('annonceurAnnonces', { count: a.listings_count })}` : nom}
    >
      {nom}
      {a.listings_count !== undefined ? <span className="text-muted-foreground"> ({a.listings_count})</span> : null}
    </Link>
  );
}

function Prix({ ligne }: { readonly ligne: RadarListingRow }) {
  const tRadar = useTranslations('superAdmin.pages.radar');
  const fmt = useFormatteurs();
  const prix = ligne.extracted?.price?.value;
  if (prix == null) return <span className="text-muted-foreground">{VALEUR_ABSENTE}</span>;
  const periode = ligne.extracted?.rent_period?.value ?? ligne.extracted?.price?.period;
  return (
    <span className="whitespace-nowrap tabular-nums">
      {fmt.montant(prix, 'XOF')}
      {estPeriode(periode) ? <span className="text-[0.6875rem] text-muted-foreground"> {tRadar(`periods.${periode}`)}</span> : null}
    </span>
  );
}

/** Le motif d'une annonce garée, échouée, ou en cours d'extraction (les 40 motifs traduits de `codes-radar`). */
function Motif({ ligne }: { readonly ligne: RadarListingRow }) {
  const tRadar = useTranslations('superAdmin.pages.radar');
  const motif = (code: string) => (MOTIFS_RADAR[code] ? tRadar(`reasons.${MOTIFS_RADAR[code]}`) : code);
  if (ligne.stage === 'captured' && ligne.stage_reason === null) {
    return <span className="text-muted-foreground">· {tRadar('extracting')}</span>;
  }
  if (ligne.stage_reason === null || (ligne.stage !== 'captured' && ligne.stage !== 'extraction_failed')) return null;
  return (
    // L'étape se colore par `STAGE_TONE` (la pastille de la ligne, ou le compteur choisi) : le motif ne la redécide pas.
    <span className="truncate text-encre-douce">
      · {ligne.stage === 'captured' ? tRadar('pending', { reason: motif(ligne.stage_reason) }) : motif(ligne.stage_reason)}
      {ligne.stage === 'extraction_failed' && suggereTexteOuCaptures(ligne.stage_reason) ? ` ${tRadar('tryTextOrCaptures')}` : null}
    </span>
  );
}

function Titre({ ligne, vue }: { readonly ligne: RadarListingRow; readonly vue: VueDesAnnonces }) {
  const tRadar = useTranslations('superAdmin.pages.radar');
  const titre = ligne.extracted?.title?.value;
  return (
    // TCK-2387 — le titre ouvre la fiche ; TCK-3065 — la fiche sait d'où l'on vient (`?from=`, le « Retour » de TCK-3066).
    <Link
      href={hrefDeLaFicheAnnonce(ligne.id, vue)}
      className={cn(
        'block truncate rounded-sm underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring',
        titre ? 'font-medium text-foreground' : 'text-muted-foreground',
      )}
    >
      {titre || tRadar('untitled')}
    </Link>
  );
}

function Quartier({ ligne }: { readonly ligne: RadarListingRow }) {
  const tRadar = useTranslations('superAdmin.pages.radar');
  const quartier = ligne.extracted?.neighborhood;
  if (!quartier?.value) return <span>{VALEUR_ABSENTE}</span>;
  return (
    <span className="truncate">
      {quartier.value}
      {quartier.neighborhood_id == null ? <span className="text-warning"> · {tRadar('neighborhoodUnmatched')}</span> : null}
    </span>
  );
}

function Site({ ligne }: { readonly ligne: RadarListingRow }) {
  const t = useTranslations(T);
  const tRadar = useTranslations('superAdmin.pages.radar');
  const libelleDuSite = useLibelleDuSite();
  return (
    <span className="block min-w-0 leading-tight">
      <span className="flex min-w-0 items-center gap-1 text-foreground">
        <span className="truncate">{libelleDuSite(ligne.source_site)}</span>
        {ligne.source_url ? (
          <a
            href={ligne.source_url}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-none rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={ligne.source_url}
          >
            <ExternalLink className="size-3" aria-hidden="true" />
          </a>
        ) : null}
      </span>
      <span className="block truncate text-[0.6875rem] text-muted-foreground">
        {ligne.discovered_by_run_id ? t('collecte') : tRadar(`kinds.${ligne.source_kind}`)}
      </span>
    </span>
  );
}

/* ──────────────────────────────────────────── Tables ──────────────────────────────────────────── */

const TH = 'h-[2.5rem] px-0 text-left align-middle text-detail font-medium text-muted-foreground';

function TableDesAnnonces({ lignes, vue }: { readonly lignes: readonly RadarListingRow[]; readonly vue: VueDesAnnonces }) {
  const t = useTranslations(T);
  const tRadar = useTranslations('superAdmin.pages.radar');
  const age = useAge();
  const avecEtape = vue.filtre === TOUTES_LES_ETAPES || vue.filtre === SOURCES_DISPARUES;
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card max-md:hidden">
      <table className="w-full min-w-[48rem] table-fixed border-collapse text-[0.8125rem]" data-testid="radar-table">
        <caption className="sr-only">{t('caption')}</caption>
        <thead>
          <tr className="border-b border-border [&>th:first-child]:pl-4 [&>th:last-child]:pr-4 [&>th+th]:pl-3">
            <th scope="col" className={TH}>{t('colonnes.titre')}</th>
            <th scope="col" className={cn(TH, 'w-[10.625rem]')}>{t('colonnes.annonceur')}</th>
            <th scope="col" className={cn(TH, 'w-[10.625rem]')}>{t('colonnes.prix')}</th>
            <th scope="col" className={cn(TH, 'w-[9.375rem]')}>{t('colonnes.site')}</th>
            <th scope="col" className={cn(TH, 'w-[5.25rem]')}>{t('colonnes.saisie')}</th>
          </tr>
        </thead>
        <tbody>
          {lignes.map((l) => (
            <tr
              key={l.id}
              data-testid={`radar-listing-${l.id}`}
              className={cn(
                'border-b border-border last:border-b-0 [&>td:first-child]:pl-4 [&>td:last-child]:pr-4 [&>td+td]:pl-3',
                avecEtape ? 'h-[3rem]' : 'h-[2.5rem]',
                (l.stage === 'duplicate' || l.stage === 'published') && 'text-encre-douce',
              )}
            >
              <td className="min-w-0 align-middle leading-tight">
                <Titre ligne={l} vue={vue} />
                <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-[0.6875rem] text-muted-foreground">
                  <Quartier ligne={l} />
                  {avecEtape ? <StatusBadge tone={STAGE_TONE[l.stage]} label={tRadar(`stages.${l.stage}`)} className="h-[1.0625rem] flex-none text-[0.625rem]" /> : null}
                  <Motif ligne={l} />
                </span>
              </td>
              <td className="truncate align-middle"><Annonceur ligne={l} /></td>
              <td className="align-middle"><Prix ligne={l} /></td>
              <td className="align-middle"><Site ligne={l} /></td>
              <td className="align-middle whitespace-nowrap text-muted-foreground">{age(l.created_at)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Au téléphone : une carte par annonce (étape, âge, titre, quartier et prix, site et annonceur). */
function CartesDesAnnonces({ lignes, vue }: { readonly lignes: readonly RadarListingRow[]; readonly vue: VueDesAnnonces }) {
  const t = useTranslations(T);
  const tRadar = useTranslations('superAdmin.pages.radar');
  const age = useAge();
  const libelleDuSite = useLibelleDuSite();
  return (
    <ul className="space-y-2 md:hidden" data-testid="radar-cartes">
      {lignes.map((l) => (
        <li key={l.id} className="rounded-xl border border-border bg-card p-3.5">
          <div className="flex items-center gap-2">
            <StatusBadge tone={STAGE_TONE[l.stage]} label={tRadar(`stages.${l.stage}`)} />
            <span className="ml-auto text-detail text-muted-foreground">{age(l.created_at)}</span>
          </div>
          <p className="mt-1.5 text-corps leading-snug font-semibold">
            <Titre ligne={l} vue={vue} />
          </p>
          <p className="mt-0.5 flex min-w-0 items-center gap-1 text-ui text-muted-foreground">
            <Quartier ligne={l} />
            <span>·</span>
            <span className="text-encre-douce"><Prix ligne={l} /></span>
          </p>
          <p className="mt-1 truncate text-detail text-muted-foreground">
            {libelleDuSite(l.source_site)} · {l.advertiser ? (l.advertiser.display_name || formaterTelephone(l.advertiser.phone ?? '')) : t('aucunNumero').toLowerCase()}
          </p>
        </li>
      ))}
    </ul>
  );
}

/** Décision 6a : un bien publié dont l'annonce d'origine a disparu — « Vérifier le bien › » ouvre sa fiche PUBLIQUE. */
function TableDesSourcesDisparues({ lignes }: { readonly lignes: readonly RadarListingRow[] }) {
  const t = useTranslations(T);
  const fmt = useFormatteurs();
  const libelleDuSite = useLibelleDuSite();
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card" data-testid="radar-disparues">
      <table className="w-full table-fixed border-collapse text-[0.8125rem] md:min-w-[46rem]">
        <caption className="sr-only">{t('captionDisparues')}</caption>
        <thead className="max-md:hidden">
          <tr className="border-b border-border [&>th:first-child]:pl-4 [&>th:last-child]:pr-4 [&>th+th]:pl-3">
            <th scope="col" className={TH}>{t('colonnes.bien')}</th>
            <th scope="col" className={cn(TH, 'w-[10rem]')}>{t('colonnes.annonceur')}</th>
            <th scope="col" className={cn(TH, 'w-[14.375rem]')}>{t('colonnes.origine')}</th>
            <th scope="col" className={cn(TH, 'w-[9.375rem]')}><span className="sr-only">{t('disparues.verifier')}</span></th>
          </tr>
        </thead>
        <tbody>
          {lignes.map((l) => {
            const bien = l.property;
            const titre = bien?.title || t('disparues.sansTitre');
            return (
              <tr
                key={l.id}
                data-testid={`radar-disparue-${l.id}`}
                className="border-b border-border last:border-b-0 max-md:flex max-md:flex-col max-md:gap-1 max-md:p-3.5 md:h-[3rem] md:[&>td:first-child]:pl-4 md:[&>td:last-child]:pr-4 md:[&>td+td]:pl-3"
              >
                <td className="min-w-0 align-middle leading-tight">
                  <span className="block truncate font-medium">{titre}</span>
                  <span className="mt-0.5 flex items-center gap-1.5 text-[0.6875rem] text-muted-foreground">
                    {bien?.reference_number ? t('disparues.reference', { reference: bien.reference_number }) : null}
                    <StatusBadge tone="attention" label={t('disparues.encoreEnLigne')} className="h-[1.0625rem] text-[0.625rem]" />
                  </span>
                </td>
                <td className="truncate align-middle"><Annonceur ligne={l} /></td>
                <td className="truncate align-middle text-encre-douce">
                  {libelleDuSite(l.source_site)}
                  {l.source_gone_at ? ` · ${t('disparues.disparueLe', { date: fmt.jourMois(l.source_gone_at) })}` : null}
                </td>
                <td className="align-middle md:text-right">
                  {bien?.slug ? (
                    <a
                      href={`/properties/${bien.slug}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={t('disparues.verifierAria', { titre })}
                      className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'bg-card')}
                    >
                      {t('disparues.verifier')}
                    </a>
                  ) : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Le pied : le coût de l'IA du jour en F CFA (`usd_to_xof`), le dollar en infobulle ; rouge au plafond. */
function PiedDuCout({ tableau }: { readonly tableau: RadarDashboardResponse['data'] | undefined }) {
  const t = useTranslations(`${T}.cout`);
  const ai = tableau?.ai;
  if (!ai) return null;
  const depense = ai.spent_today_usd;
  const budget = ai.daily_budget_usd;
  const plafondAtteint = budget !== null && comparerMontantsIa(depense, budget) >= 0;
  const enXof = (usd: string) => equivalentXofIa(usd, ai.usd_to_xof) ?? formaterMontantIa(usd);
  const classeDuMontant = cn('tabular-nums', plafondAtteint ? 'font-medium text-destructive' : 'text-encre-douce');
  const valeurs = {
    depense: enXof(depense),
    plafond: budget !== null ? enXof(budget) : '',
  };
  return (
    <p
      className="text-detail text-muted-foreground"
      data-testid="radar-cout"
      title={budget !== null
        ? t('infobulle', { depense: formaterMontantIa(depense), plafond: formaterMontantIa(budget) })
        : t('infobulleSansPlafond', { depense: formaterMontantIa(depense) })}
    >
      {t.rich(budget !== null ? 'avecPlafond' : 'sansPlafond', {
        ...valeurs,
        montant: (texte) => <span className={classeDuMontant}>{texte}</span>,
        borne: (texte) => <span className="tabular-nums">{texte}</span>,
      })}
    </p>
  );
}

/* ──────────────────────────────────────────── La liste ──────────────────────────────────────────── */

/**
 * TCK-3065 (audit 12, chantier C, décisions 4a et 6a ; maquette `console-f12-annonces` a) — sous le bandeau : les
 * filtres (Étape, Site, Cible, recherche « Titre, quartier ou numéro », tous dans l'adresse et appliqués par l'API),
 * puis la file — une table de lignes de 40 px au bureau, des cartes au téléphone — ou la file des sources disparues,
 * et le coût de l'IA en pied.
 */
export function RadarWorkList({ annonces }: { readonly annonces: AnnoncesDuRadar }) {
  const t = useTranslations(T);
  const tRadar = useTranslations('superAdmin.pages.radar');
  const { vue, changer, liste, tableau } = annonces;
  const lignes = liste.data?.data ?? [];
  const total = liste.data?.meta.total;
  const disparues = vue.filtre === SOURCES_DISPARUES;

  let corps;
  if (lignes.length === 0) {
    corps = vue.recherche ? (
      <EmptyState icon={<SearchX className="size-6" aria-hidden="true" />} title={t('rechercheVide.title')} description={t('rechercheVide.description')} />
    ) : disparues ? (
      <EmptyState title={t('disparues.vide.title')} description={t('disparues.vide.description')} />
    ) : (
      <EmptyState title={tRadar('emptyFiltered.title')} description={tRadar('emptyFiltered.description')} />
    );
  } else if (disparues) {
    corps = <TableDesSourcesDisparues lignes={lignes} />;
  } else {
    corps = (
      <>
        <TableDesAnnonces lignes={lignes} vue={vue} />
        <CartesDesAnnonces lignes={lignes} vue={vue} />
      </>
    );
  }

  return (
    <div className="space-y-3">
      <FiltresDesAnnonces annonces={annonces} total={total} />
      <p className="text-ui font-semibold md:hidden" data-testid="radar-entete-mobile">
        {t('enteteMobile', { filtre: t(`filtres.${vue.filtre}`), count: total ?? 0 })}{' '}
        <span className="font-normal text-muted-foreground">· {t(`triCourt.${cleDuTri(vue.filtre)}`)}</span>
      </p>
      {disparues && lignes.length > 0 ? <p className="text-[0.8125rem] text-muted-foreground">{t('disparues.phrase')}</p> : null}
      {corps}
      {liste.data && liste.data.meta.last_page > 1 ? (
        <Pagination page={liste.data.meta.current_page} lastPage={liste.data.meta.last_page} onChange={(page) => changer({ page })} />
      ) : null}
      <PiedDuCout tableau={tableau.data?.data} />
    </div>
  );
}
