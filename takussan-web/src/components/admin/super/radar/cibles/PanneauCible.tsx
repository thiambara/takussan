'use client';

import { useId, useState, type FormEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { Loader2, Pin, X } from 'lucide-react';

import { ErrorState } from '@/components/feedback';
import { PiedDeSurface } from '@/components/ui/pied-de-surface';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { WarningBanner } from '@/components/ui/warning-banner';
import { useFormatteurs } from '@/lib/format/useFormatteurs';
import type { ApiError } from '@/lib/api';
import { createRadarTarget, radarKeys, updateRadarTarget } from '@/lib/queries/radar';
import { fetchRadarSupplyGap, radarObservatoireKeys } from '@/lib/queries/radar-observatoire';
import { cn } from '@/lib/utils';
import {
  RADAR_PROPERTY_TYPES,
  RADAR_SOURCE_SITES,
  RADAR_TARGET_NAME_MAX,
  type RadarContract,
  type RadarSourceSite,
  type RadarTarget,
  type RadarTargetChanges,
  type RadarTargetResponse,
} from '@/types/radar';
import { Geste } from '@/components/admin/super/briques/Geste';
import { useSourcesDeLaCollecte } from '../collecte/lectures';
import { ChoixDesLieux } from './ChoixDesLieux';
import {
  BROUILLON_VIDE,
  brouillonDe,
  criteresDe,
  memesCriteres,
  morceauxDuResume,
  nomDerive,
  SEPARATEUR_DU_RESUME,
  type BrouillonCriteres,
} from './criteres';
import { useMessageRefusCible } from './useMessageRefusCible';

/**
 * L'ordre des types : celui des filtres de la recherche publique (`FilterSidebar`, TCK-633), qui met en tête ce que
 * le marché dakarois cherche. Les seize valeurs de `PropertyType`, sans exception.
 */
const TYPES_DANS_L_ORDRE = [
  'apartment', 'house', 'villa', 'studio', 'room', 'land', 'office', 'shop',
  'warehouse', 'hotel', 'resort', 'garage', 'parking', 'farm', 'factory', 'other',
] as const satisfies readonly (typeof RADAR_PROPERTY_TYPES)[number][];

/** TCK-3067 (lot fidélité 5) — les cinq puces de la maquette a-4 ; les onze autres se déplient (« Autres types »). */
const TYPES_EN_TETE: readonly string[] = ['apartment', 'house', 'villa', 'studio', 'land'];

/** « Chambres » de la maquette : un plancher (« 3 et plus »). Un plafond déjà enregistré se lit et se garde. */
const CHAMBRES_AU_MOINS = [1, 2, 3, 4, 5] as const;
/** « Fraîcheur » de la maquette (« Moins de 30 jours ») ; une autre valeur enregistrée se lit et se garde. */
const FRAICHEURS = [7, 14, 30, 60, 90] as const;

const INDIFFERENT = 'indifferent';
const ACTUEL = 'actuel';

/** Le libellé d'un champ, celui de `Champ` des maquettes de la console : 12 px, 500, encre douce (TCK-658). */
function Libelle({ children, htmlFor, id }: { readonly children: ReactNode; readonly htmlFor?: string; readonly id?: string }) {
  const classe = 'mb-1 block text-detail font-medium text-encre-douce';
  return htmlFor ? (
    <label htmlFor={htmlFor} id={id} className={classe}>{children}</label>
  ) : (
    <p id={id} className={classe}>{children}</p>
  );
}

/** Le champ de la maquette : 34 px, `rounded-lg`, bord `border`, 13 px. */
const CLASSE_CHAMP = 'h-[2.125rem] rounded-lg border-border text-base md:text-ui';
// Le `Champ` de la maquette : marge de 12 px et aucune marge verticale (le déclencheur en porte une, centrée par la hauteur).
const CLASSE_LISTE = cn(CLASSE_CHAMP, 'w-full bg-card py-0 pl-3 portee-console:font-normal');

/** Une puce de choix (`Puce` des maquettes de la console) : 30 px, pleine en encre quand elle est choisie. */
function Puce({ actif, onClick, children }: { readonly actif: boolean; readonly onClick: () => void; readonly children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={actif}
      onClick={onClick}
      className={cn(
        'inline-flex h-[1.875rem] flex-none items-center gap-1.5 rounded-full border px-3 text-ui font-medium whitespace-nowrap transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
        actif ? 'border-foreground bg-foreground text-background' : 'border-border bg-card text-foreground hover:border-foreground/40',
      )}
    >
      {children}
    </button>
  );
}

/** Un bouton radio de la maquette (16 px, point primaire) — qu'on peut décocher : aucun des deux, c'est l'un ou l'autre. */
function Radio({ coche, onClick, children }: { readonly coche: boolean; readonly onClick: () => void; readonly children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={coche}
      onClick={onClick}
      className="flex min-h-8 items-center gap-2 rounded-sm text-ui md:min-h-0 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      <span
        aria-hidden="true"
        className={cn('inline-flex size-4 flex-none items-center justify-center rounded-full border', coche ? 'border-primary' : 'border-foreground/30 bg-card')}
      >
        {coche ? <span className="size-2 rounded-full bg-primary" /> : null}
      </span>
      {children}
    </button>
  );
}

interface ChampListeProps {
  readonly id: string;
  readonly libelle: string;
  readonly valeur: string;
  readonly options: readonly { readonly value: string; readonly label: string }[];
  readonly onChange: (valeur: string) => void;
}

function ChampListe({ id, libelle, valeur, options, onChange }: ChampListeProps) {
  return (
    <div>
      <Libelle id={`${id}-libelle`}>{libelle}</Libelle>
      <Select value={valeur} onValueChange={(v) => v && onChange(v)} items={options}>
        <SelectTrigger id={id} aria-labelledby={`${id}-libelle`} className={CLASSE_LISTE}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function ChampPrix({ id, libelle, valeur, onChange, vide, devise }: {
  readonly id: string;
  readonly libelle: string;
  readonly valeur: string;
  readonly onChange: (valeur: string) => void;
  readonly vide: string;
  readonly devise: string;
}) {
  return (
    <div>
      <Libelle htmlFor={id}>{libelle}</Libelle>
      <div className="relative">
        {/* ADR-0135 — un prix XOF prend le profil `montant`. */}
        <Input
          profil="montant"
          id={id}
          min={0}
          value={valeur}
          placeholder={vide}
          onChange={(event) => onChange(event.target.value)}
          className={cn(CLASSE_CHAMP, 'bg-card pr-14 tabular-nums')}
        />
        <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-ui text-muted-foreground">
          {devise}
        </span>
      </div>
    </div>
  );
}

interface PanneauCibleProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** Absente : une création. Présente : le réglage de cette cible (jamais `retired` : l'appelant ne l'ouvre pas). */
  readonly cible?: RadarTarget;
  /** Appelé avec la cible que l'API vient de rendre. */
  readonly onEnregistree?: (cible: RadarTarget) => void;
}

/**
 * TCK-2469 (ADR-0087 §5) — créer ou régler une cible, dans un panneau. Le formulaire ne juge rien : un refus de l'API
 * (`radar.targets.*`) se lit par son code, champ et borne nommés.
 *
 * TCK-3067 (lot fidélité 5) — le panneau de la maquette `f12-collecte` a-4 : 520 px au bureau sous un voile léger ;
 * lieux du référentiel en jetons, type en puces, transaction, chambres, prix, meublé et fraîcheur sur deux colonnes,
 * les sites qui la lisent (allumé / éteint), puis l'aperçu en phrase ; « Annuler » à gauche, « Poser la cible » à
 * droite. Le nom reste en tête : l'API l'exige (`name`, 120 au plus) et le réglage d'une cible la renomme.
 *
 * Une cible de la demande dont on modifie les CRITÈRES devient épinglée (l'API le fait) : le panneau le dit avant.
 * Seuls le nom et les critères qui ont changé partent (`PATCH`).
 */
/** TCK-3037 (ADR-0142 § 2) — `targets` (POST/PATCH) : `platform.radar.publish`. Sans le geste, rien n'est rendu. */
export function PanneauCible(props: PanneauCibleProps) {
  return (
    <Geste geste="platform.radar.publish">
      <PanneauCibleAutorise {...props} />
    </Geste>
  );
}

function PanneauCibleAutorise({ open, onOpenChange, cible, onEnregistree }: PanneauCibleProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        // La maquette : 520 px, sous le liseré de 4 px de la coque, ombre `panneau`, voile `foreground/12`.
        className="w-full border-l border-border shadow-panneau sm:top-1 sm:h-auto sm:w-[32.5rem]"
        overlayClassName="top-1 bg-foreground/12"
        data-testid="radar-cible-panneau"
      >
        {/* Remonté à chaque ouverture : le brouillon repart de la cible enregistrée, jamais d'une saisie abandonnée. */}
        {open ? <FormulaireCible cible={cible} onFermer={() => onOpenChange(false)} onEnregistree={onEnregistree} /> : null}
      </SheetContent>
    </Sheet>
  );
}

interface FormulaireCibleProps {
  readonly cible?: RadarTarget;
  readonly onFermer: () => void;
  readonly onEnregistree?: (cible: RadarTarget) => void;
}

function FormulaireCible({ cible, onFermer, onEnregistree }: FormulaireCibleProps) {
  const t = useTranslations('superAdmin.pages.radar.targets');
  const locale = useLocale();
  const tTypes = useTranslations('property.types');
  const tSites = useTranslations('superAdmin.pages.radar.sites');
  const fmt = useFormatteurs();
  const queryClient = useQueryClient();
  const messageRefus = useMessageRefusCible();
  const sources = useSourcesDeLaCollecte();
  const id = useId();

  const [nom, setNom] = useState(cible?.name ?? '');
  const [brouillon, setBrouillon] = useState<BrouillonCriteres>(cible ? brouillonDe(cible.criteria) : BROUILLON_VIDE);
  const [tousLesTypes, setTousLesTypes] = useState(false);
  const regler = (changes: Partial<BrouillonCriteres>) => setBrouillon((avant) => ({ ...avant, ...changes }));

  const criteres = criteresDe(brouillon);
  const resume = morceauxDuResume(criteres, { t, tTypes, tSites, fmt });
  // Décision de la session (lot fidélité 5, option b) : la création n'a pas de champ « Nom » (maquette a-4) ; le nom
  // envoyé (`name`, exigé par l'API) est dérivé des critères. Le réglage d'une cible garde le champ, pour la renommer.
  const nomEnvoye = cible ? nom.trim() : nomDerive(criteres, { t, tTypes, tSites, fmt, locale });
  // L'observatoire (le manque de l'offre, maquette a-4) : lu seulement quand la cible nomme un quartier ; parmi eux, celui
  // où l'offre lue ailleurs dépasse le plus le catalogue se dit sous l'aperçu. Rien si aucun ne manque.
  const manques = useQuery({
    queryKey: radarObservatoireKeys.supplyGap(),
    queryFn: fetchRadarSupplyGap,
    enabled: brouillon.neighborhoods.length > 0,
    staleTime: 5 * 60_000,
  });
  const nomsChoisis = new Set(brouillon.neighborhoods.map((q) => q.name.toLocaleLowerCase('fr')));
  const manque = brouillon.neighborhoods.length === 0
    ? undefined
    : (manques.data?.data.supply_gap ?? [])
        .filter((ligne) => ligne.gap > 0 && ligne.neighborhood.name !== null && nomsChoisis.has(ligne.neighborhood.name.toLocaleLowerCase('fr')))
        .sort((a, b) => b.gap - a.gap)[0];
  const criteresModifies = cible ? !memesCriteres(criteres, cible.criteria) : true;
  const epinglera = cible?.origin === 'demand' && !cible.pinned && criteresModifies;

  const enregistrer = useMutation<RadarTargetResponse, ApiError, void>({
    mutationFn: () => {
      if (!cible) return createRadarTarget({ name: nomEnvoye, criteria: criteres });
      const changes: RadarTargetChanges = {
        ...(nom.trim() !== cible.name ? { name: nom.trim() } : {}),
        ...(criteresModifies ? { criteria: criteres } : {}),
      };
      return updateRadarTarget(cible.id, changes);
    },
    onSuccess: (reponse) => {
      queryClient.setQueryData(radarKeys.target(reponse.data.id), reponse);
      void queryClient.invalidateQueries({ queryKey: radarKeys.targetLists() });
      onEnregistree?.(reponse.data);
      onFermer();
    },
  });

  const rienAEnvoyer = cible !== undefined && nom.trim() === cible.name && !criteresModifies;
  const pret = nomEnvoye !== '' && !rienAEnvoyer && !enregistrer.isPending;

  const envoyer = (event: FormEvent) => {
    event.preventDefault();
    if (pret) enregistrer.mutate();
  };

  const refus = enregistrer.error;
  const doublon = refus?.codeMetier === 'radar.targets.duplicate' ? refus : null;
  const idDoublon = doublon ? Number(doublon.params.target_id) : NaN;

  // ── Type : les cinq de la maquette, puis tout type déjà choisi ; « Autres types » déplie les seize.
  const typesVus = tousLesTypes
    ? TYPES_DANS_L_ORDRE
    : TYPES_DANS_L_ORDRE.filter((type) => TYPES_EN_TETE.includes(type) || brouillon.types.includes(type));
  const typesCaches = TYPES_DANS_L_ORDRE.length - typesVus.length;

  // ── Chambres : un plancher ; une fourchette enregistrée (un plafond) se lit telle quelle tant qu'on n'y touche pas.
  const auMoins = brouillon.bedroomsMin.trim();
  const auPlus = brouillon.bedroomsMax.trim();
  const chambresUsuelles = auPlus === '' && (auMoins === '' || (CHAMBRES_AU_MOINS as readonly number[]).includes(Number(auMoins)));
  const valeurChambres = chambresUsuelles ? (auMoins === '' ? INDIFFERENT : auMoins) : ACTUEL;
  const optionsChambres = [
    { value: INDIFFERENT, label: t('form.any') },
    ...(chambresUsuelles
      ? []
      : [{
          value: ACTUEL,
          label: auMoins !== '' && auPlus !== ''
            ? t('form.bedroomsRange', { min: auMoins, max: auPlus })
            : auPlus !== '' ? t('form.bedroomsUpTo', { max: auPlus }) : t('form.bedroomsAtLeast', { min: auMoins }),
        }]),
    ...CHAMBRES_AU_MOINS.map((n) => ({ value: String(n), label: t('form.bedroomsAtLeast', { min: n }) })),
  ];

  // ── Fraîcheur : les valeurs usuelles ; une autre valeur enregistrée se propose aussi.
  const age = brouillon.maxAgeDays.trim();
  const ageUsuel = age === '' || (FRAICHEURS as readonly number[]).includes(Number(age));
  const optionsFraicheur = [
    { value: INDIFFERENT, label: t('form.freshnessAny') },
    ...(ageUsuel ? [] : [{ value: age, label: t('form.freshnessDays', { days: age }) }]),
    ...FRAICHEURS.map((n) => ({ value: String(n), label: t('form.freshnessDays', { days: n }) })),
  ];

  // ── Sites : ceux que la collecte connaît (avec leur état), sinon la liste fixe ; un site déjà choisi reste listé.
  const etats = new Map<RadarSourceSite, boolean>((sources.data?.data ?? []).map((s) => [s.site, s.enabled]));
  const sitesConnus: readonly RadarSourceSite[] = etats.size > 0 ? [...etats.keys()] : RADAR_SOURCE_SITES;
  const sitesVus = [...sitesConnus, ...brouillon.sites.filter((site) => !sitesConnus.includes(site))];

  return (
    <>
      <div className="flex flex-none items-start gap-2 border-b border-border py-3 pr-2 pl-5">
        <div className="min-w-0 flex-1">
          <SheetTitle className="truncate text-titre-panneau font-semibold">
            {cible ? t('form.editTitle', { name: cible.name }) : t('form.createTitle')}
          </SheetTitle>
          <SheetDescription className="mt-0.5 text-detail text-muted-foreground">{t('form.description')}</SheetDescription>
        </div>
        <Button type="button" variant="ghost" size="icon" onClick={onFermer} aria-label={t('form.close')} className="size-9 text-foreground">
          <X className="size-5" aria-hidden="true" />
        </Button>
      </div>

      <form onSubmit={envoyer} className="flex min-h-0 flex-1 flex-col" aria-describedby={`${id}-resume`} noValidate>
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {epinglera ? (
            <WarningBanner icon={<Pin className="size-4" aria-hidden="true" />} data-testid="radar-cible-epinglera">
              {t('form.willPin')}
            </WarningBanner>
          ) : null}

          {cible ? (
            <div>
              <Libelle htmlFor={`${id}-nom`}>{t('form.name')}</Libelle>
              <Input
                profil="mots"
                id={`${id}-nom`}
                value={nom}
                maxLength={RADAR_TARGET_NAME_MAX}
                onChange={(event) => setNom(event.target.value)}
                placeholder={t('form.namePlaceholder')}
                required
                aria-required="true"
                autoComplete="off"
                className={cn(CLASSE_CHAMP, 'bg-card')}
              />
            </div>
          ) : null}

          <div>
            <Libelle htmlFor={`${id}-lieux`}>{t('form.places')}</Libelle>
            <ChoixDesLieux
              id={`${id}-lieux`}
              villes={brouillon.cities}
              quartiers={brouillon.neighborhoods}
              onVilles={(cities) => regler({ cities })}
              onQuartiers={(neighborhoods) => regler({ neighborhoods })}
            />
          </div>

          <fieldset>
            <legend className="mb-1 w-full text-detail font-medium text-encre-douce">{t('form.type')}</legend>
            <div className="flex flex-wrap gap-1.5">
              {typesVus.map((type) => {
                const actif = brouillon.types.includes(type);
                return (
                  <Puce
                    key={type}
                    actif={actif}
                    onClick={() => regler({ types: actif ? brouillon.types.filter((v) => v !== type) : [...brouillon.types, type] })}
                  >
                    {tTypes(type)}
                  </Puce>
                );
              })}
              {typesCaches > 0 || tousLesTypes ? (
                <button
                  type="button"
                  aria-expanded={tousLesTypes}
                  onClick={() => setTousLesTypes((avant) => !avant)}
                  className="inline-flex h-[1.875rem] items-center rounded-full px-2 text-ui font-medium text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  {tousLesTypes ? t('form.fewerTypes') : t('form.moreTypes', { count: typesCaches })}
                </button>
              ) : null}
            </div>
          </fieldset>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <fieldset>
              <legend className="mb-1 w-full text-detail font-medium text-encre-douce">{t('fields.contract')}</legend>
              <div className="flex gap-4">
                {(['rent', 'sale'] as const satisfies readonly RadarContract[]).map((contrat) => (
                  <Radio
                    key={contrat}
                    coche={brouillon.contract === contrat}
                    onClick={() => regler({ contract: brouillon.contract === contrat ? null : contrat })}
                  >
                    {t(`form.contractChoice.${contrat}`)}
                  </Radio>
                ))}
              </div>
            </fieldset>
            <ChampListe
              id={`${id}-chambres`}
              libelle={t('form.bedrooms')}
              valeur={valeurChambres}
              options={optionsChambres}
              onChange={(v) => {
                if (v === ACTUEL) return;
                regler({ bedroomsMin: v === INDIFFERENT ? '' : v, bedroomsMax: '' });
              }}
            />
            <ChampPrix
              id={`${id}-prix-min`}
              libelle={t('fields.price_min')}
              valeur={brouillon.priceMin}
              onChange={(priceMin) => regler({ priceMin })}
              vide={t('form.priceNone')}
              devise={t('form.currency')}
            />
            <ChampPrix
              id={`${id}-prix-max`}
              libelle={t('fields.price_max')}
              valeur={brouillon.priceMax}
              onChange={(priceMax) => regler({ priceMax })}
              vide={t('form.priceNone')}
              devise={t('form.currency')}
            />
            <ChampListe
              id={`${id}-meuble`}
              libelle={t('fields.furnished')}
              valeur={brouillon.furnished === null ? INDIFFERENT : brouillon.furnished ? 'oui' : 'non'}
              options={[
                { value: INDIFFERENT, label: t('form.any') },
                { value: 'oui', label: t('form.furnishedChoice.yes') },
                { value: 'non', label: t('form.furnishedChoice.no') },
              ]}
              onChange={(v) => regler({ furnished: v === INDIFFERENT ? null : v === 'oui' })}
            />
            <ChampListe
              id={`${id}-fraicheur`}
              libelle={t('form.freshness')}
              valeur={age === '' ? INDIFFERENT : age}
              options={optionsFraicheur}
              onChange={(v) => regler({ maxAgeDays: v === INDIFFERENT ? '' : v })}
            />
          </div>

          <fieldset>
            <legend className="mb-1 w-full text-detail font-medium text-encre-douce">{t('form.sitesReading')}</legend>
            <div className="space-y-1.5">
              {sitesVus.map((site) => {
                const actif = brouillon.sites.includes(site);
                const allume = etats.get(site);
                return (
                  <label key={site} className="flex items-center gap-2 text-ui">
                    <Checkbox
                      className="size-[1rem] rounded-[0.25rem]"
                      checked={actif}
                      onCheckedChange={() => regler({ sites: actif ? brouillon.sites.filter((v) => v !== site) : [...brouillon.sites, site] })}
                    />
                    {tSites(site)}
                    {allume === undefined ? null : (
                      <span className="text-muted-foreground">· {allume ? t('form.siteOn') : t('form.siteOff')}</span>
                    )}
                  </label>
                );
              })}
            </div>
            <p className="mt-1 text-detail text-muted-foreground">{t('form.sitesHint')}</p>
          </fieldset>

          <div id={`${id}-resume`} aria-live="polite" data-testid="radar-cible-apercu" className="rounded-lg bg-muted/60 p-3">
            <p className="mb-1 text-detail font-semibold text-muted-foreground">{t('form.preview')}</p>
            <p className={cn('text-onglet leading-snug text-pretty', resume.length > 0 ? 'text-foreground' : 'text-muted-foreground')}>
              {resume.length > 0 ? resume.join(SEPARATEUR_DU_RESUME) : t('form.previewEmpty')}
            </p>
            {manque ? (
              <p className="mt-1.5 text-detail text-muted-foreground" data-testid="radar-cible-manque">
                {t('form.supplyGap', { name: manque.neighborhood.name ?? '', online: manque.radar_online, catalog: manque.catalog_public })}
              </p>
            ) : null}
          </div>

          {refus ? (
            <div className="space-y-1.5" data-testid="radar-cible-refus">
              <ErrorState message={messageRefus(refus)} />
              {Number.isInteger(idDoublon) && idDoublon > 0 ? (
                <Link
                  href={`/super-admin/radar/targets/${idDoublon}`}
                  className="inline-block rounded-sm text-ui text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  {t('errors.seeDuplicate')}
                </Link>
              ) : null}
            </div>
          ) : null}
        </div>

        <PiedDeSurface className="flex flex-none items-center gap-2 border-t border-border px-5 py-3">
          <Button type="button" variant="ghost" onClick={onFermer} className="text-encre-douce">{t('form.cancel')}</Button>
          <span className="flex-1" />
          <Button type="submit" disabled={!pret}>
            {enregistrer.isPending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
            {cible ? t('form.save') : t('form.create')}
          </Button>
        </PiedDeSurface>
      </form>
    </>
  );
}
