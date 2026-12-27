'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useId, useMemo, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { PanelTopClose, PanelTopOpen, Search, SlidersHorizontal, X } from 'lucide-react';

import { PiedDeSurface } from '@/components/ui/pied-de-surface';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DatePicker } from '@/components/ui/date-picker';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { fieldDensityScope } from '@/components/ui/field-density';
import { cn } from '@/lib/utils';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import {
  contractTypeValues,
  propertyStatusFilterValues,
  propertyTypeValues,
} from '@/lib/enums/property';
import {
  PROPERTY_ENUM_NAMESPACES,
  contractTypeOptions,
  enumLabel,
  propertyStatusFilterOptions,
  propertyTypeOptions,
  type Traducteur,
} from '@/components/property-form/options';

import { EmplacementsDuLotProvider } from './emplacements-du-lot';

/**
 * Quick filters bar for the dashboard property list. Primary controls stay
 * visible (search, sort, scope toggles); advanced controls live behind a
 * disclosure to reduce noise. All state is URL-synced so the list is
 * shareable / SSR-aware. Filtering is pushed server-side via spatie
 * `filter[...]` — never done on the already-loaded client array.
 *
 * TCK-644 — sous `lg`, seule la recherche reste à l'écran ; le tri, les deux cases et les
 * critères passent dans une feuille du bas, derrière un bouton « Filtres » qui compte les filtres
 * actifs.
 *
 * TCK-3851 (maquette « Assemblée ») — au bureau, la barre d'outils colle en haut de la liste ; « Filtres » déplie
 * les critères AU-DESSUS du tableau, repliés au départ dans les deux modes : la liste garde sa largeur, donc ses
 * colonnes. Repliés, les filtres posés restent lisibles : le compte du bouton et les puces. En Gestion, la bande
 * d'occupation, la barre, la table et la pagination font une seule carte. Pendant une sélection, la barre du lot
 * prend la place de la barre d'outils (`emplacements-du-lot`).
 * **Les commandes de la feuille appellent les MÊMES `updateParam(s)` que la barre
 * d'ordinateur** : elles ne fabriquent aucune URL à elles, c'est ce qui garantit qu'un filtre
 * déplacé produit la même requête (éprouvé commande par commande dans
 * `PropertyListFilters.mobile.tck-644.test.tsx`).
 */

const ALL_VALUE = '__all__';

/**
 * Le tri porte une CLÉ de libellé, pas un libellé (patron TCK-286). La valeur, elle, est le
 * paramètre `sort=` envoyé au backend : les deux ne se confondent pas et ne se dérivent pas
 * l'une de l'autre.
 */
const SORT_OPTIONS = [
  { value: '-created_at', labelKey: 'newest' },
  { value: 'created_at', labelKey: 'oldest' },
  { value: 'price', labelKey: 'priceAsc' },
  { value: '-price', labelKey: 'priceDesc' },
  { value: '-views_count', labelKey: 'viewsDesc' },
  { value: 'views_count', labelKey: 'viewsAsc' },
] as const;

/** TCK-2638 — « Retards d'abord » (`sort=retard`, TCK-2637) : le tri du mode Gestion, en tête. */
const SORT_OPTIONS_GESTION = [{ value: 'retard', labelKey: 'retard' }, ...SORT_OPTIONS] as const;

/**
 * TCK-2638 (lot B2, vérification adverse) — pendant une recherche sans `sort=`, l'API classe par
 * pertinence (TCK-662, `defaultSortsWithRelevance`) : le sélecteur le dit, au lieu d'afficher un tri
 * qui ne s'applique pas. Cette valeur ne part JAMAIS au serveur : la choisir efface `sort=`.
 */
const TRI_PERTINENCE = 'pertinence';

/**
 * Ce que compte le bouton « Filtres » de la feuille : les critères avancés et les deux cases.
 * Ni la recherche — elle reste visible au-dessus — ni le tri, qui ordonne la liste sans la
 * restreindre.
 */
const SCOPE_KEYS = ['only_mine', 'include_archived'] as const;

const ADVANCED_KEYS = [
  'city',
  'price_min',
  'price_max',
  'status',
  'type',
  'contract_type',
  'visibility',
  'user_id',
  // TCK-2908 — « Tous les bailleurs » (le panneau du bureau, mode Gestion).
  'owner_profile_id',
  // TCK-2928 — les biens d'un membre, ouverts depuis sa fiche (`filter[agent]`).
  'agent',
  'created_from',
  'created_to',
] as const;

/** `lg` : le bouton « Filtres » déplie le panneau au bureau, ouvre la feuille dessous. */
const REQUETE_BUREAU = '(min-width: 64rem)';

/** Ce que « Réinitialiser » du panneau n'efface pas : la vue (le mode), et ce qui n'est pas un filtre. */
const HORS_FILTRES: ReadonlySet<string> = new Set(['mode', 'page', 'per_page', 'voir']);

export function PropertyListFilters({
  currentUserId,
  agentOptions = [],
  bailleurOptions,
  mode = 'annonces',
  basculeMesBiens = true,
  enTete,
  total,
  sousLaBarre,
  pied,
  children,
}: {
  readonly currentUserId: number;
  readonly agentOptions?: readonly { id: number; name: string }[];
  /**
   * TCK-2908 — les bailleurs de l'agence (profils, invités compris) : « Tous les bailleurs » dans le panneau
   * du mode Gestion (`filter[owner_profile_id]`). Absents (lecteur sans accès au carnet) : pas de liste.
   */
  readonly bailleurOptions?: readonly { id: number; name: string }[];
  /** TCK-2638 — le mode de la liste : il ajoute « Retards d'abord » et survit à « Tout réinitialiser ». */
  readonly mode?: 'gestion' | 'annonces';
  /** TCK-2638 — « Mes biens » n'est pas proposée au bailleur : sa liste n'a que ses biens. */
  readonly basculeMesBiens?: boolean;
  /** TCK-3851 — en tête de la carte de la Gestion, avant la barre : la bande d'occupation. */
  readonly enTete?: ReactNode;
  /** Le `meta.total` : « N biens » au bout de la barre (Gestion, bureau), la place de « tout sélectionner » (Annonces). */
  readonly total?: number;
  /** Sous la barre, avant la liste : les pastilles du téléphone. */
  readonly sousLaBarre?: ReactNode;
  /** Après la liste : la pagination — au bureau, le pied de la carte de la table (Gestion). */
  readonly pied?: ReactNode;
  /** La liste. */
  readonly children?: ReactNode;
}) {
  const t = useTranslations('propertyDashboard.filters');
  const tChips = useTranslations('propertyDashboard.filters.chips');
  const tList = useTranslations('propertyDashboard.list');
  const tType = useTranslations(PROPERTY_ENUM_NAMESPACES.type);
  const tStatus = useTranslations(PROPERTY_ENUM_NAMESPACES.status);
  const tContract = useTranslations(PROPERTY_ENUM_NAMESPACES.contractType);
  const tScope = useTranslations(PROPERTY_ENUM_NAMESPACES.visibilityScope);
  const router = useRouter();
  const searchParams = useSearchParams();
  const gestion = mode === 'gestion';
  const currentSearch = searchParams.get('search') ?? '';
  const currentCity = searchParams.get('city') ?? '';
  const currentStatus = searchParams.get('status') ?? '';
  const currentType = searchParams.get('type') ?? '';
  const currentContract = searchParams.get('contract_type') ?? '';
  const currentVisibility = searchParams.get('visibility') ?? '';
  const currentAgent = searchParams.get('user_id') ?? '';
  const currentOwner = searchParams.get('owner_profile_id') ?? '';
  const currentPriceMin = searchParams.get('price_min') ?? '';
  const currentPriceMax = searchParams.get('price_max') ?? '';
  const currentCreatedFrom = searchParams.get('created_from') ?? '';
  const currentCreatedTo = searchParams.get('created_to') ?? '';
  // TCK-2638 (lot B2) — « Retards d'abord » est le tri par défaut de la Gestion (maquette retenue) ; le
  // serveur le pose (`page.tsx`), l'URL reste nue tant qu'on garde le défaut. Pendant une recherche,
  // l'ordre appliqué sans `sort=` est la pertinence, dans les deux modes : c'est lui que le sélecteur
  // affiche, et tout autre tri — « Retards d'abord » compris — s'écrit alors dans l'URL.
  const enRecherche = currentSearch !== '';
  const triImplicite = enRecherche ? TRI_PERTINENCE : gestion ? 'retard' : '-created_at';
  const currentSort = searchParams.get('sort') ?? triImplicite;
  const includeArchived = searchParams.get('include_archived') === '1';
  const onlyMine = searchParams.get('only_mine') === '1';

  const sortOptions = [
    ...(enRecherche ? [{ value: TRI_PERTINENCE, labelKey: 'pertinence' }] : []),
    ...(gestion ? SORT_OPTIONS_GESTION : SORT_OPTIONS),
  ].map((opt) => ({
    value: opt.value,
    label: t(`sort.${opt.labelKey}`),
  }));

  const activeFilters = useMemo(
    () =>
      buildActiveChips(searchParams, {
        currentUserId,
        agentOptions,
        bailleurOptions,
        tChips,
        tFiltres: t,
        tStatus,
        tType,
        tContract,
        tScope,
      }),
    [
      searchParams,
      currentUserId,
      agentOptions,
      bailleurOptions,
      t,
      tChips,
      tStatus,
      tType,
      tContract,
      tScope,
    ],
  );

  const advancedActiveCount = useMemo(
    () =>
      ADVANCED_KEYS.reduce(
        (acc, key) => acc + (searchParams.get(key) ? 1 : 0),
        0,
      ),
    [searchParams],
  );

  const [sheetOpen, setSheetOpen] = useState(false);
  const [panneauOuvert, setPanneauOuvert] = useState(false);
  const idDuPanneau = useId();
  const bureau = useMatchesMedia(REQUETE_BUREAU);
  // TCK-3851 — les emplacements où la liste, enfant de cette barre, rend sa sélection.
  const [barreDuLot, setBarreDuLot] = useState<HTMLElement | null>(null);
  const [caseDuLot, setCaseDuLot] = useState<HTMLElement | null>(null);
  const emplacements = useMemo(() => ({ barre: barreDuLot, toutSelectionner: caseDuLot }), [barreDuLot, caseDuLot]);

  const filtresActifs =
    advancedActiveCount + SCOPE_KEYS.filter((key) => searchParams.get(key) === '1').length;

  const updateParams = useCallback(
    (updates: Record<string, string | null>) => {
      const params = new URLSearchParams(searchParams.toString());
      for (const [key, value] of Object.entries(updates)) {
        if (value && value !== ALL_VALUE) {
          params.set(key, value);
        } else {
          params.delete(key);
        }
      }
      params.delete('page'); // reset pagination on filter change
      router.replace(`?${params.toString()}`);
    },
    [router, searchParams],
  );

  const updateParam = useCallback(
    (key: string, value: string | null) => updateParams({ [key]: value }),
    [updateParams],
  );

  /** Le tri : le défaut du mode n'écrit rien dans l'URL (TCK-2638, lot B2). */
  const choisirTri = (value: string) => updateParam('sort', value === triImplicite ? null : value);

  const onSearchSubmit = useCallback(
    (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const form = new FormData(e.currentTarget);
      updateParams({
        search: String(form.get('search') ?? '').trim() || null,
      });
    },
    [updateParams],
  );

  const onAdvancedSubmit = useCallback(
    (e: React.FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const form = new FormData(e.currentTarget);
      updateParams({
        city: String(form.get('city') ?? '').trim() || null,
        price_min: String(form.get('price_min') ?? '').trim() || null,
        price_max: String(form.get('price_max') ?? '').trim() || null,
      });
    },
    [updateParams],
  );

  /** La feuille applique la saisie libre (ville, prix) comme « Appliquer », puis se referme. */
  const onSheetSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    onAdvancedSubmit(e);
    setSheetOpen(false);
  };

  const toggleMine = (checked: boolean) =>
    updateParams({
      only_mine: checked ? '1' : null,
      user_id: checked ? null : currentAgent || null,
    });

  const toggleArchived = (checked: boolean) =>
    updateParam('include_archived', checked ? '1' : null);

  // TCK-2638 — le mode est une vue, pas un filtre : « Tout réinitialiser » le garde.
  const modeDeLUrl = searchParams.get('mode');
  const resetAll = useCallback(() => {
    router.replace(modeDeLUrl ? `?mode=${encodeURIComponent(modeDeLUrl)}` : '?');
  }, [router, modeDeLUrl]);

  const criteresProps: CriteresAvancesProps = {
    t,
    tList,
    tStatus,
    tType,
    tContract,
    tScope,
    currentUserId,
    agentOptions,
    valeurs: {
      city: currentCity,
      priceMin: currentPriceMin,
      priceMax: currentPriceMax,
      status: currentStatus,
      type: currentType,
      contract: currentContract,
      visibility: currentVisibility,
      agent: onlyMine ? String(currentUserId) : currentAgent,
      createdFrom: currentCreatedFrom,
      createdTo: currentCreatedTo,
    },
    updateParam,
    updateParams,
  };
  const champs = champsDesCriteres(criteresProps);
  const champsCompacts = champsDesCriteres({ ...criteresProps, compacts: true });

  const aReinitialiser = [...searchParams.keys()].some((cle) => !HORS_FILTRES.has(cle));

  // UN bouton « Filtres » (TCK-644) : sous `lg` il ouvre la feuille, au bureau il déplie le panneau en place — et ses
  // attributs disent lequel des deux.
  const Icone = panneauOuvert ? PanelTopClose : PanelTopOpen;
  const boutonFiltres = (
    <Button
      type="button"
      variant="outline"
      // Le nom accessible CONTIENT le libellé visible (WCAG 2.5.3) et dit combien de filtres sont posés.
      aria-label={bureau ? t('panneau.boutonAria', { count: filtresActifs }) : t('mobile.buttonAria', { count: filtresActifs })}
      {...(bureau
        ? { 'aria-expanded': panneauOuvert, 'aria-controls': panneauOuvert ? idDuPanneau : undefined }
        : { 'aria-haspopup': 'dialog' as const })}
      onClick={() => (bureau ? setPanneauOuvert((ouvert) => !ouvert) : setSheetOpen(true))}
      className={cn(
        'h-11 shrink-0 gap-2 rounded-xl bg-card px-3.5 shadow-xs lg:order-first lg:h-controle lg:rounded-lg lg:px-3 lg:shadow-none',
        filtresActifs > 0 && 'border-primary/40 text-primary-deep',
      )}
    >
      <SlidersHorizontal aria-hidden="true" className="size-4 lg:hidden" />
      <Icone aria-hidden="true" strokeWidth={1.5} className="hidden size-4 text-muted-foreground lg:block" />
      <span>{t('mobile.button')}</span>
      {filtresActifs > 0 ? (
        <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-semibold tabular-nums text-primary-foreground">
          {filtresActifs}
        </span>
      ) : null}
    </Button>
  );

  return (
    <EmplacementsDuLotProvider value={emplacements}>
      <div
        className={cn(
          '[--barre-de-la-liste:calc(var(--spacing)*13)] pointer-coarse:[--barre-de-la-liste:calc(var(--spacing)*15)]',
          gestion ? 'lg:rounded-xl lg:border lg:border-border lg:bg-card' : 'lg:-mt-2.5',
        )}
      >
        {enTete}
        {/* Colle en haut de la page dès `md` : la sélection et la recherche restent à portée. Sous `md`, la coque
            porte la barre du lot, et la barre d'outils défile avec la page. */}
        <div
          className={cn(
            'px-4 md:sticky md:top-0 md:z-20 md:bg-background md:px-0',
            gestion ? 'lg:bg-card' : 'flex items-center gap-2 lg:-mx-1 lg:px-1',
          )}
        >
          {/* « Tout sélectionner » (Annonces, bureau) : sa place est tenue dès le premier rendu, et il ne bouge pas quand
              la barre du lot remplace la barre d'outils. */}
          {!gestion && total ? (
            <div ref={setCaseDuLot} className="-ml-2 hidden size-8 flex-none lg:block pointer-coarse:size-controle" />
          ) : null}
          <div className="group/barre min-w-0 flex-1">
            <div
              ref={setBarreDuLot}
              className={cn(
                !gestion &&
                  '[--barre-de-la-liste:calc(var(--spacing)*11)] *:my-1 *:rounded-lg pointer-coarse:[--barre-de-la-liste:calc(var(--spacing)*13)]',
              )}
            />
            <div
              data-testid="barre-d-outils"
              className={cn(
                'flex items-center gap-2 md:min-h-(--barre-de-la-liste) md:group-has-[[data-barre-du-lot]]/barre:hidden lg:gap-2.5',
                gestion && 'lg:px-4',
              )}
            >
              {/* L'ordre du DOM suit la lecture : « Filtres » avant la recherche au bureau, après elle dessous. */}
              {bureau ? boutonFiltres : null}
              <form
                onSubmit={onSearchSubmit}
                className={cn('relative min-w-0 flex-1', gestion && 'lg:max-w-[calc(var(--spacing)*94.44)]')}
              >
                <label htmlFor="property-search" className="sr-only">
                  {t('searchLabel')}
                </label>
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  id="property-search"
                  name="search"
                  profil="recherche"
                  placeholder={t('searchPlaceholder')}
                  className={cn(
                    'rounded-xl bg-card pl-9 shadow-xs lg:rounded-lg lg:shadow-none',
                    gestion && 'lg:bg-transparent',
                  )}
                  defaultValue={currentSearch}
                  key={currentSearch}
                />
              </form>
              {bureau ? null : boutonFiltres}

              <div data-testid="filtres-ordinateur" className="hidden lg:contents">
                {gestion ? null : (
                  // Sous `xl`, la place manque : ces trois listes passent dans le panneau.
                  <div className="hidden xl:contents">
                    {champsCompacts.type}
                    {champsCompacts.visibility}
                    {champsCompacts.agent}
                  </div>
                )}
                <div className={cn('flex-none', gestion ? 'w-[calc(var(--spacing)*50)]' : 'w-[calc(var(--spacing)*44)]')}>
                  <Select
                    value={currentSort}
                    onValueChange={(v) => choisirTri((v ?? triImplicite) as string)}
                    items={sortOptions}
                  >
                    <SelectTrigger className="w-full" aria-label={t('sortLabel')}>
                      <SelectValue placeholder={t('sortPlaceholder')} />
                    </SelectTrigger>
                    <SelectContent>
                      {sortOptions.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {gestion && total !== undefined ? (
                  <span data-testid="total-de-la-liste" className="ml-auto text-ui whitespace-nowrap text-muted-foreground tabular-nums">
                    {t('total', { count: total })}
                  </span>
                ) : null}
              </div>
            </div>
          </div>
        </div>

        {panneauOuvert ? (
          <PanneauDesFiltres
            id={idDuPanneau}
            dansLaCarte={gestion}
            onReinitialiser={aReinitialiser ? resetAll : undefined}
            onSubmit={onAdvancedSubmit}
            bascules={
              <>
                {basculeMesBiens ? <LigneInterrupteur label={t('toggleMine')} checked={onlyMine} onChange={toggleMine} /> : null}
                <LigneInterrupteur label={t('toggleArchived')} checked={includeArchived} onChange={toggleArchived} />
              </>
            }
          >
            {gestion ? (
              <>
                {champs.type}
                {/* TCK-2908 — « Tous les bailleurs » à côté de l'agent : un filtre serveur. */}
                {bailleurOptions ? (
                  <FilterSelect
                    label={t('ownerLabel')}
                    value={currentOwner || ALL_VALUE}
                    onChange={(v) => updateParam('owner_profile_id', v === ALL_VALUE ? null : v)}
                    placeholder={t('ownerAll')}
                    options={[
                      { value: ALL_VALUE, label: t('ownerAll') },
                      ...bailleurOptions.map((b) => ({ value: String(b.id), label: b.name })),
                    ]}
                  />
                ) : null}
                {champs.agent}
                {champs.visibility}
              </>
            ) : (
              // Dès `xl`, ces trois listes sont dans la barre.
              <div data-testid="criteres-de-la-barre" className="contents xl:hidden">
                {champs.type}
                {champs.visibility}
                {champs.agent}
              </div>
            )}
            {champs.status}
            {champs.contract}
            {champs.createdFrom}
            {champs.createdTo}
            <Critere libelle={t('cityAria')}>{champs.city}</Critere>
            <div className="grid grid-cols-2 gap-2">
              <Critere libelle={t('priceMinPlaceholder')}>{champs.priceMin}</Critere>
              <Critere libelle={t('priceMaxPlaceholder')}>{champs.priceMax}</Critere>
            </div>
          </PanneauDesFiltres>
        ) : null}

        {/* Les puces des filtres posés — une rangée qui défile de bord à bord sous `lg`, qui passe à la ligne dès `lg`.
            Panneau replié ou non, on voit ce qui restreint la liste. */}
        {activeFilters.length > 0 ? (
          <div
            data-testid="filtres-poses"
            className={cn(
              'mt-3 flex items-center gap-2 overflow-x-auto px-4 [scrollbar-width:none] md:-mx-6 md:mt-1 md:px-6 lg:mx-0 lg:flex-wrap lg:overflow-visible lg:px-0 [&::-webkit-scrollbar]:hidden',
              gestion ? 'lg:mt-0 lg:border-t lg:border-border lg:px-4 lg:py-2.5' : 'lg:mb-2',
            )}
          >
            {activeFilters.map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={() => updateParam(chip.key, null)}
                className="relative inline-flex min-h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-muted px-3 py-1 text-xs text-foreground outline-none transition-colors before:absolute before:inset-x-0 before:-inset-y-1.5 hover:bg-border focus-visible:ring-3 focus-visible:ring-ring lg:min-h-7 lg:px-2.5 pointer-coarse:min-h-8"
              >
                {chip.label ? <span className="text-muted-foreground">{chip.label}:</span> : null}
                <span className="font-medium">{chip.value}</span>
                <X aria-hidden="true" className="size-3 text-muted-foreground" />
                <span className="sr-only">
                  {t('removeChip', { label: chip.label || chip.value })}
                </span>
              </button>
            ))}
            <button
              type="button"
              onClick={resetAll}
              className="relative shrink-0 whitespace-nowrap rounded-sm text-xs font-medium text-primary underline-offset-4 outline-none before:absolute before:inset-x-0 before:top-1/2 before:h-controle before:-translate-y-1/2 hover:underline focus-visible:ring-3 focus-visible:ring-ring"
            >
              {t('resetAll')}
            </button>
          </div>
        ) : null}

        {sousLaBarre ? <div className="lg:hidden">{sousLaBarre}</div> : null}
        <div className={cn(gestion ? 'lg:border-t lg:border-border' : 'max-lg:mt-1')}>{children}</div>
        {pied ? <div className={cn(gestion ? 'max-lg:mt-3' : 'mt-3')}>{pied}</div> : null}
      </div>

      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent
          side="bottom"
          className="max-h-[88dvh] rounded-t-3xl"
        >
          <div aria-hidden="true" className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-border" />
          <SheetHeader className="flex-row items-start justify-between gap-4 px-5 pt-3 pb-4">
            <div className="min-w-0">
              <SheetTitle className="font-display text-xl font-semibold tracking-tight">
                {t('mobile.title')}
              </SheetTitle>
              <SheetDescription className="mt-0.5">{t('mobile.consigne')}</SheetDescription>
            </div>
            {filtresActifs > 0 || activeFilters.length > 0 ? (
              <button
                type="button"
                onClick={resetAll}
                className="mt-1 shrink-0 rounded-sm text-sm font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring"
              >
                {t('resetAll')}
              </button>
            ) : null}
          </SheetHeader>

          <form onSubmit={onSheetSubmit} className="flex min-h-0 flex-1 flex-col">
            <div
              {...fieldDensityScope()}
              className="min-h-0 flex-1 space-y-7 overflow-y-auto overscroll-contain px-5 pb-6"
            >
              <fieldset>
                <legend className="mb-3 text-sm font-semibold text-foreground">
                  {t('mobile.sortHeading')}
                </legend>
                <div className="grid grid-cols-2 gap-2">
                  {sortOptions.map((opt) => (
                    <label
                      key={opt.value}
                      className="relative flex min-h-11 cursor-pointer items-center justify-center rounded-xl bg-muted/60 px-3 text-center text-sm text-foreground transition-colors has-checked:bg-primary has-checked:font-medium has-checked:text-primary-foreground has-focus-visible:ring-3 has-focus-visible:ring-ring"
                    >
                      <input
                        type="radio"
                        name="tri-mobile"
                        value={opt.value}
                        checked={currentSort === opt.value}
                        onChange={() => choisirTri(opt.value)}
                        className="sr-only"
                      />
                      {opt.label}
                    </label>
                  ))}
                </div>
              </fieldset>

              <fieldset>
                <legend className="mb-1 text-sm font-semibold text-foreground">
                  {t('mobile.scopeHeading')}
                </legend>
                <div className="divide-y divide-border">
                  {basculeMesBiens ? <LigneACocher label={t('toggleMine')} checked={onlyMine} onChange={toggleMine} /> : null}
                  <LigneACocher
                    label={t('toggleArchived')}
                    checked={includeArchived}
                    onChange={toggleArchived}
                  />
                </div>
              </fieldset>

              <fieldset className="space-y-3">
                <legend className="mb-3 text-sm font-semibold text-foreground">
                  {t('mobile.criteriaHeading')}
                </legend>
                <CriteresDeLaFeuille champs={champs} />
              </fieldset>
            </div>

            <PiedDeSurface className="shrink-0 border-t border-border bg-card px-5 pt-3 pb-[calc(var(--spacing)*3+env(safe-area-inset-bottom))]">
              <Button type="submit" size="lg" className="h-12 w-full rounded-xl text-base">
                {t('mobile.showResults')}
              </Button>
            </PiedDeSurface>
          </form>
        </SheetContent>
      </Sheet>
    </EmplacementsDuLotProvider>
  );
}

/**
 * TCK-3851 — le panneau de filtres du bureau, déplié au-dessus de la liste, en quatre colonnes : tout ce que la liste
 * sait filtrer, l'occupation exceptée (la bande la porte). Il appelle les MÊMES `updateParam(s)` que la feuille du
 * téléphone (TCK-644) : un filtre déplacé produit la même requête.
 */
function PanneauDesFiltres({
  id,
  dansLaCarte,
  onReinitialiser,
  onSubmit,
  bascules,
  children,
}: {
  readonly id: string;
  readonly dansLaCarte: boolean;
  readonly onReinitialiser?: () => void;
  readonly onSubmit: (e: React.FormEvent<HTMLFormElement>) => void;
  readonly bascules: ReactNode;
  readonly children: ReactNode;
}) {
  const t = useTranslations('propertyDashboard.filters');
  return (
    <section
      id={id}
      aria-label={t('panneau.aria')}
      data-testid="panneau-de-filtres"
      className={cn(
        'hidden border-border px-4 py-3.5 lg:block',
        dansLaCarte ? 'border-t bg-muted/30' : 'mb-3 rounded-xl border bg-card',
      )}
    >
      <form data-testid="filtres-avances-ordinateur" onSubmit={onSubmit} className="grid grid-cols-4 gap-x-4 gap-y-3">
        {children}
        <div className="col-span-full flex flex-wrap items-center gap-x-5 gap-y-2">
          <Button type="submit" variant="outline">
            {t('apply')}
          </Button>
          {bascules}
          {onReinitialiser ? (
            <Button type="button" variant="link" onClick={onReinitialiser} className="ml-auto px-0">
              {t('panneau.reinitialiser')}
            </Button>
          ) : null}
        </div>
      </form>
    </section>
  );
}

/** Un champ du panneau et son libellé ; le champ porte déjà le sien (`aria-label`), celui-ci n'est que pour l'œil. */
function Critere({ libelle, children }: { readonly libelle: string; readonly children: ReactNode }) {
  return (
    <div className="min-w-0">
      <p aria-hidden="true" className="mb-1 text-xs text-muted-foreground">
        {libelle}
      </p>
      {children}
    </div>
  );
}

/** L'interrupteur du panneau : la ligne entière est la cible (un `<label>` l'enveloppe). */
function LigneInterrupteur({
  label,
  checked,
  onChange,
}: {
  readonly label: string;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex min-h-controle cursor-pointer items-center gap-2 text-sm">
      <Switch checked={checked} onCheckedChange={(valeur) => onChange(valeur)} />
      {label}
    </label>
  );
}

/** La case de la feuille : une ligne entière au pouce, libellé à gauche, case à droite. */
function LigneACocher({
  label,
  checked,
  onChange,
}: {
  readonly label: string;
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex min-h-12 cursor-pointer items-center justify-between gap-4 text-sm text-foreground has-focus-visible:ring-3 has-focus-visible:ring-ring">
      {label}
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="size-5 shrink-0 cursor-pointer rounded border-border accent-primary"
      />
    </label>
  );
}

interface CriteresAvancesProps {
  readonly t: ReturnType<typeof useTranslations<'propertyDashboard.filters'>>;
  readonly tList: ReturnType<typeof useTranslations<'propertyDashboard.list'>>;
  readonly tStatus: Traducteur;
  readonly tType: Traducteur;
  readonly tContract: Traducteur;
  readonly tScope: Traducteur;
  readonly currentUserId: number;
  readonly agentOptions: readonly { id: number; name: string }[];
  readonly valeurs: {
    readonly city: string;
    readonly priceMin: string;
    readonly priceMax: string;
    readonly status: string;
    readonly type: string;
    readonly contract: string;
    readonly visibility: string;
    readonly agent: string;
    readonly createdFrom: string;
    readonly createdTo: string;
  };
  readonly updateParam: (key: string, value: string | null) => void;
  readonly updateParams: (updates: Record<string, string | null>) => void;
  /** Les listes de la barre du bureau (mode Annonces) : sans libellé au-dessus, à largeur fixe. */
  readonly compacts?: boolean;
}

type NomDeChamp =
  | 'city'
  | 'priceMin'
  | 'priceMax'
  | 'status'
  | 'type'
  | 'contract'
  | 'visibility'
  | 'agent'
  | 'createdFrom'
  | 'createdTo';

/**
 * Les critères, UNE fois pour tous les emplacements (TCK-644, TCK-2638 lot B2) : la feuille du bas, le
 * panneau du bureau et la barre des Annonces ne diffèrent que par la disposition. Deux copies auraient
 * fini par ne plus envoyer la même requête.
 */
function champsDesCriteres({
  t,
  tList,
  tStatus,
  tType,
  tContract,
  tScope,
  currentUserId,
  agentOptions,
  valeurs,
  updateParam,
  updateParams,
  compacts = false,
}: CriteresAvancesProps): Readonly<Record<NomDeChamp, ReactNode>> {
  const largeur = compacts ? 'w-[calc(var(--spacing)*35)] flex-none' : undefined;
  return {
    city: (
      <Input
        aria-label={t('cityAria')}
        profil="lieu"
        name="city"
        placeholder={t('cityPlaceholder')}
        defaultValue={valeurs.city}
        key={`city-${valeurs.city}`}
      />
    ),
    priceMin: (
      <Input
        aria-label={t('priceMinAria')}
        name="price_min"
        profil="montant"
        placeholder={t('priceMinPlaceholder')}
        defaultValue={valeurs.priceMin}
        key={`pmin-${valeurs.priceMin}`}
      />
    ),
    priceMax: (
      <Input
        aria-label={t('priceMaxAria')}
        name="price_max"
        profil="montant"
        placeholder={t('priceMaxPlaceholder')}
        defaultValue={valeurs.priceMax}
        key={`pmax-${valeurs.priceMax}`}
      />
    ),
    status: (
      <FilterSelect
        label={t('statusLabel')}
        value={valeurs.status || ALL_VALUE}
        onChange={(v) => updateParam('status', v === ALL_VALUE ? null : v)}
        placeholder={t('statusAll')}
        options={[
          { value: ALL_VALUE, label: t('statusAll') },
          ...propertyStatusFilterOptions(tStatus),
        ]}
      />
    ),
    type: (
      <FilterSelect
        label={t('typeLabel')}
        libelleMasque={compacts}
        className={largeur}
        value={valeurs.type || ALL_VALUE}
        onChange={(v) => updateParam('type', v === ALL_VALUE ? null : v)}
        placeholder={t('typeAll')}
        options={[
          { value: ALL_VALUE, label: t('typeAll') },
          ...propertyTypeOptions(tType),
        ]}
      />
    ),
    contract: (
      <FilterSelect
        label={t('contractLabel')}
        value={valeurs.contract || ALL_VALUE}
        onChange={(v) => updateParam('contract_type', v === ALL_VALUE ? null : v)}
        placeholder={t('contractAll')}
        options={[
          { value: ALL_VALUE, label: t('contractAll') },
          ...contractTypeOptions(tContract),
        ]}
      />
    ),
    visibility: (
      <FilterSelect
        label={t('visibilityLabel')}
        libelleMasque={compacts}
        className={compacts ? 'w-[calc(var(--spacing)*40)] flex-none' : undefined}
        value={valeurs.visibility || ALL_VALUE}
        onChange={(v) => updateParam('visibility', v === ALL_VALUE ? null : v)}
        placeholder={t('visibilityAll')}
        options={[
          // Dans la barre, sans libellé au-dessus, « Toutes » ne dirait pas de quoi.
          { value: ALL_VALUE, label: t(compacts ? 'visibilityAllCompact' : 'visibilityAll') },
          { value: 'public', label: tScope('public') },
          { value: 'private', label: tScope('private') },
        ]}
      />
    ),
    agent: (
      <FilterSelect
        label={t('agentLabel')}
        libelleMasque={compacts}
        className={largeur}
        value={valeurs.agent || ALL_VALUE}
        onChange={(v) =>
          updateParams({
            user_id: v === ALL_VALUE ? null : v,
            only_mine: null,
          })
        }
        placeholder={t('agentAll')}
        options={[
          { value: ALL_VALUE, label: t('agentAll') },
          ...agentOptions.map((agent) => ({
            value: String(agent.id),
            label:
              agent.id === currentUserId
                ? tList('agentSelf', { name: agent.name })
                : agent.name,
          })),
        ]}
      />
    ),
    createdFrom: (
      <div>
        <label className="mb-1 block text-xs text-muted-foreground">
          {t('createdFrom')}
        </label>
        <DatePicker
          aria-label={t('createdFrom')}
          value={valeurs.createdFrom}
          onValueChange={(value) => updateParam('created_from', value || null)}
        />
      </div>
    ),
    createdTo: (
      <div>
        <label className="mb-1 block text-xs text-muted-foreground">
          {t('createdTo')}
        </label>
        <DatePicker
          aria-label={t('createdTo')}
          value={valeurs.createdTo}
          onValueChange={(value) => updateParam('created_to', value || null)}
        />
      </div>
    ),
  };
}

/** La feuille du bas : une colonne au pouce, en deux colonnes de 2 ; son pied valide (pas d'« Appliquer »). */
function CriteresDeLaFeuille({ champs }: { readonly champs: Readonly<Record<NomDeChamp, ReactNode>> }) {
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2">{champs.city}</div>
        {champs.priceMin}
        {champs.priceMax}
      </div>
      <div className="grid grid-cols-2 gap-3">
        {champs.status}
        {champs.type}
        {champs.contract}
        {champs.visibility}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2">{champs.agent}</div>
        {champs.createdFrom}
        {champs.createdTo}
      </div>
    </>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  placeholder,
  options,
  libelleMasque = false,
  className,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  options: readonly { value: string; label: string }[];
  /** TCK-2638 (lot B2) — la barre des Annonces : le déclencheur porte déjà le nom (`aria-label`). */
  libelleMasque?: boolean;
  className?: string;
}) {
  return (
    <div className={className}>
      {libelleMasque ? null : <label className="mb-1 block text-xs text-muted-foreground">{label}</label>}
      <Select
        value={value}
        onValueChange={(v) => onChange((v ?? '') as string)}
        items={options}
      >
        <SelectTrigger className="w-full" aria-label={label}>
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {options.map((opt) => (
            <SelectItem key={opt.value} value={opt.value}>
              {opt.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/**
 * Fabrique les puces de filtre actif.
 *
 * Fonction de module — donc un endroit où `useTranslations` n'est PAS appelable. Comme
 * `puceDeChaqueFiltreActif` (`src/types/search.ts`), elle reçoit les traducteurs déjà bornés à
 * leur espace de noms et les applique elle-même. *(Ce docblock citait
 * `SearchToolbar.fabriqueEtiquettes` (TCK-292) ; TCK-340 l'a fondue dans la table
 * `SEARCH_FILTER_KEYS`, et le renvoi pointait vers un symbole disparu.)* Ce n'est pas un contournement : c'est la forme que
 * prend « la donnée porte la clé, le rendu la résout » quand la donnée est calculée.
 */
function buildActiveChips(
  searchParams: URLSearchParams,
  ctx: {
    readonly currentUserId: number;
    readonly agentOptions: readonly { id: number; name: string }[];
    readonly bailleurOptions?: readonly { id: number; name: string }[];
    readonly tChips: Traducteur;
    readonly tFiltres: Traducteur;
    readonly tStatus: Traducteur;
    readonly tType: Traducteur;
    readonly tContract: Traducteur;
    readonly tScope: Traducteur;
  },
): { key: string; label: string; value: string }[] {
  const chips: { key: string; label: string; value: string }[] = [];
  const search = searchParams.get('search');
  if (search) chips.push({ key: 'search', label: ctx.tChips('search'), value: search });
  const status = searchParams.get('status');
  if (status) {
    chips.push({ key: 'status', label: ctx.tChips('status'), value: enumLabel(ctx.tStatus, propertyStatusFilterValues, status) });
  }
  const type = searchParams.get('type');
  if (type) {
    chips.push({ key: 'type', label: ctx.tChips('type'), value: enumLabel(ctx.tType, propertyTypeValues, type) });
  }
  const contract = searchParams.get('contract_type');
  if (contract) {
    chips.push({
      key: 'contract_type',
      label: ctx.tChips('contract'),
      value: enumLabel(ctx.tContract, contractTypeValues, contract),
    });
  }
  const visibility = searchParams.get('visibility');
  if (visibility) {
    chips.push({
      key: 'visibility',
      label: ctx.tChips('visibility'),
      value: ctx.tScope(visibility === 'public' ? 'public' : 'private'),
    });
  }
  const city = searchParams.get('city');
  if (city) chips.push({ key: 'city', label: ctx.tChips('city'), value: city });
  const priceMin = searchParams.get('price_min');
  if (priceMin) chips.push({ key: 'price_min', label: ctx.tChips('priceMin'), value: priceMin });
  const priceMax = searchParams.get('price_max');
  if (priceMax) chips.push({ key: 'price_max', label: ctx.tChips('priceMax'), value: priceMax });
  const createdFrom = searchParams.get('created_from');
  if (createdFrom) {
    chips.push({ key: 'created_from', label: ctx.tChips('createdFrom'), value: createdFrom });
  }
  const createdTo = searchParams.get('created_to');
  if (createdTo) {
    chips.push({ key: 'created_to', label: ctx.tChips('createdTo'), value: createdTo });
  }
  const userId = searchParams.get('user_id');
  if (userId) {
    const agent = ctx.agentOptions.find((a) => String(a.id) === userId);
    chips.push({ key: 'user_id', label: ctx.tChips('agent'), value: agent?.name ?? userId });
  }
  // TCK-2928 — « Biens suivis » de la fiche d'un membre : le nom, lu sur les lignes (il saisit ou suit
  // chacune), sinon l'identifiant.
  const suiviPar = searchParams.get('agent');
  if (suiviPar) {
    const agent = ctx.agentOptions.find((a) => String(a.id) === suiviPar);
    chips.push({ key: 'agent', label: ctx.tChips('suiviPar'), value: agent?.name ?? suiviPar });
  }
  // TCK-2908 — le bailleur choisi au bureau se retire aussi au téléphone, où le panneau n'est pas.
  const ownerProfileId = searchParams.get('owner_profile_id');
  if (ownerProfileId) {
    const bailleur = ctx.bailleurOptions?.find((b) => String(b.id) === ownerProfileId);
    chips.push({ key: 'owner_profile_id', label: ctx.tChips('owner'), value: bailleur?.name ?? ownerProfileId });
  }
  // TCK-3851 — les deux bascules, dites par leur seul nom. L'onglet « Archivés » des Annonces pose déjà la puce de son
  // statut : l'inclusion des archives ne se redit pas.
  if (searchParams.get('only_mine') === '1') chips.push({ key: 'only_mine', label: '', value: ctx.tFiltres('toggleMine') });
  if (searchParams.get('include_archived') === '1' && status !== 'archived') {
    chips.push({ key: 'include_archived', label: '', value: ctx.tFiltres('toggleArchived') });
  }
  return chips;
}
