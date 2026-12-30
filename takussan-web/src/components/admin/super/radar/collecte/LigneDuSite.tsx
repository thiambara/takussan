'use client';

import { useId, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { ChevronDown, ChevronRight, MoreHorizontal, Pause, Play, TriangleAlert } from 'lucide-react';

import { Geste, usePeutAgir } from '@/components/admin/super/briques/Geste';
import { StatusBadge } from '@/components/console';
import { ValeurChangeeAilleurs } from '@/components/forms/ValeurChangeeAilleurs';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { WarningBanner } from '@/components/ui/warning-banner';
import { useMessageErreurApi } from '@/hooks/useMessageErreurApi';
import { useSaisieRelue } from '@/hooks/useSaisieRelue';
import type { ApiError } from '@/lib/api';
import { lireNombre } from '@/lib/clavier';
import { useFormatteurs, VALEUR_ABSENTE } from '@/lib/format/useFormatteurs';
import { patchRadarCrawlSource, radarKeys, startRadarCrawlRun } from '@/lib/queries/radar';
import { cn } from '@/lib/utils';
import {
  RADAR_CRAWL_DISCOVERIES,
  RADAR_CRAWL_FREQUENCY_MAX,
  RADAR_CRAWL_FREQUENCY_MIN,
  RADAR_CRAWL_MAX_NEW_PER_RUN,
  RADAR_CRAWL_MAX_PAGES_LIMIT,
  RADAR_CRAWL_MAX_START_URLS,
  RADAR_CRAWL_SCOPES,
  type RadarCrawlDiscovery,
  type RadarCrawlScope,
  type RadarCrawlSource,
  type RadarCrawlSourceChanges,
} from '@/types/radar';
import { ERREURS_COLLECTE_RADAR } from '../codes-radar';
import { useLibelleDArret } from './PassagesDeLaCollecte';
import { TON_DU_PASSAGE } from './tons';

/** Le chemin d'où l'on pose une cible (« Poser une cible », AC3). */
export const CHEMIN_DES_CIBLES = '/super-admin/radar/targets';

/**
 * Le libellé d'un refus de l'onglet, lu par son code ; à défaut, le libellé générique de l'API. TCK-2438 : une URL de
 * départ refusée est nommée par son rang (`params.field`, `start_urls.N`), avec les bornes et les hôtes que l'API rend.
 */
function useMessageEchecCollecte() {
  const t = useTranslations('superAdmin.pages.radar.crawl');
  const tErreurs = useTranslations('superAdmin.pages.radar.crawl.errors');
  const messageErreur = useMessageErreurApi({
    tables: [{
      t: tErreurs,
      codes: ERREURS_COLLECTE_RADAR,
      parametres: (_code, erreur) => {
        const { field, max, hosts } = erreur.params;
        const rang = /^start_urls\.(\d+)$/.exec(String(field ?? ''));
        return {
          rank: rang ? Number(rang[1]) + 1 : '',
          max: typeof max === 'number' ? max : '',
          hosts: Array.isArray(hosts) ? hosts.join(', ') : '',
        };
      },
    }],
  });
  return (erreur: unknown): string => messageErreur(erreur, t('errors.generic'));
}

/** Les lignes non vides d'un champ, sans leurs espaces de bord : ce que l'API enregistre. */
const lignes = (texte: string): string[] =>
  texte
    .split('\n')
    .map((ligne) => ligne.trim())
    .filter((ligne) => ligne !== '');

/** « toutes les 6 h », « toutes les 90 min » : la fréquence en minutes, dite comme un rythme. */
export function useFrequence() {
  const t = useTranslations('superAdmin.pages.radar.collecte.sites');
  return (minutes: number) => (minutes % 60 === 0 ? t('everyHours', { count: minutes / 60 }) : t('everyMinutes', { count: minutes }));
}

/** Un choix exclusif en contrôle segmenté (portée, découverte) : la forme de la maquette. */
function Segment<T extends string>({
  idLegende,
  legende,
  valeurs,
  actif,
  libelle,
  desactive,
  testId,
  onChoisir,
}: {
  readonly idLegende: string;
  readonly legende: string;
  readonly valeurs: readonly T[];
  readonly actif: T;
  readonly libelle: (v: T) => string;
  readonly desactive: (v: T) => boolean;
  readonly testId: (v: T) => string;
  readonly onChoisir: (v: T) => void;
}) {
  return (
    <div role="group" aria-labelledby={idLegende} className="space-y-1">
      <span id={idLegende} className="block text-detail font-medium text-encre-douce">{legende}</span>
      <div className="inline-flex gap-0.5 rounded-md bg-muted p-0.5">
        {valeurs.map((valeur) => {
          const estActif = valeur === actif;
          return (
            <button
              key={valeur}
              type="button"
              aria-pressed={estActif}
              disabled={desactive(valeur)}
              onClick={() => { if (!estActif) onChoisir(valeur); }}
              data-testid={testId(valeur)}
              className={cn(
                'min-h-8 rounded-[0.3125rem] px-3 text-ui transition-[background-color,color,box-shadow] duration-150 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50',
                estActif ? 'bg-card font-medium text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {libelle(valeur)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Les réglages d'un site, dépliés sous sa ligne — au `super_admin` seul (`platform.radar.publish`). TCK-2469 : la portée
 * et sa conséquence ; TCK-2467 : la découverte (sitemap désactivé, et pourquoi, sur un site qui n'en a pas) ; fréquence
 * 60 à 10 080 min, pages 1 à 20, URL de départ (10 au plus, sur les hôtes permis, la valeur par défaut rappelée).
 *
 * TCK-3822 (P330.09) — « Enregistrer » n'envoie que les champs changés : les pages et les adresses réglées par un autre
 * entre-temps restent. Une relecture ne touche pas la saisie.
 */
export function ReglagesDuSite({
  source,
  occupe,
  onRegler,
}: {
  readonly source: RadarCrawlSource;
  readonly occupe: boolean;
  readonly onRegler: (changes: RadarCrawlSourceChanges) => void;
}) {
  const t = useTranslations('superAdmin.pages.radar.crawl');
  const { valeurs, modifies, changees, saisir, reprendre } = useSaisieRelue(
    { frequence: String(source.frequency_minutes), pages: String(source.max_pages), urls: (source.start_urls ?? []).join('\n') },
    (cle, a, b) => (cle === 'urls' ? lignes(a).join('\n') === lignes(b).join('\n') : lireNombre(a) === lireNombre(b)),
  );
  const id = useId();
  const portee: RadarCrawlScope = source.scope ?? 'targeted';
  const decouverte = source.discovery;
  const sitemap = source.sitemap_available !== false;
  const conflit = (cle: keyof typeof valeurs, enregistree: string) =>
    changees.has(cle) ? <ValeurChangeeAilleurs valeur={enregistree} champId={`${id}-${cle}`} onReprendre={() => reprendre(cle)} /> : null;

  return (
    <form
      id={`radar-collecte-reglages-${source.site}`}
      className="grid gap-x-5 gap-y-4 border-t border-border bg-muted/25 px-5 py-4 lg:grid-cols-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (modifies.size === 0) return;
        onRegler({
          ...(modifies.has('frequence') ? { frequency_minutes: Number(lireNombre(valeurs.frequence)) } : {}),
          ...(modifies.has('pages') ? { max_pages: Number(lireNombre(valeurs.pages)) } : {}),
          ...(modifies.has('urls') ? { start_urls: lignes(valeurs.urls) } : {}),
        });
      }}
    >
      <div className="lg:col-span-3" data-testid={`radar-collecte-portee-${source.site}`}>
        <div className="flex flex-wrap items-end gap-x-3 gap-y-1">
          <Segment
            idLegende={`${id}-portee`}
            legende={t('scope.label')}
            valeurs={RADAR_CRAWL_SCOPES}
            actif={portee}
            libelle={(v) => t(`scope.values.${v}`)}
            desactive={() => occupe}
            testId={(v) => `radar-collecte-portee-${source.site}-${v}`}
            onChoisir={(scope) => onRegler({ scope })}
          />
          <p className="pb-1.5 text-detail text-muted-foreground">{t(`scope.consequence.${portee}`)}</p>
        </div>
      </div>
      {decouverte ? (
        <div className="space-y-1 lg:col-span-3" data-testid={`radar-collecte-decouverte-${source.site}`}>
          <Segment<RadarCrawlDiscovery>
            idLegende={`${id}-decouverte`}
            legende={t('discovery.label')}
            valeurs={RADAR_CRAWL_DISCOVERIES}
            actif={decouverte}
            libelle={(v) => t(`discovery.values.${v}`)}
            desactive={(v) => occupe || (v === 'sitemap' && !sitemap)}
            testId={(v) => `radar-collecte-decouverte-${source.site}-${v}`}
            onChoisir={(discovery) => onRegler({ discovery })}
          />
          <p className="text-detail text-muted-foreground">
            {sitemap ? t(`discovery.consequence.${decouverte}`, { max: source.max_new_per_run ?? RADAR_CRAWL_MAX_NEW_PER_RUN }) : t('discovery.unavailable')}
          </p>
        </div>
      ) : null}
      <div className="space-y-1">
        <Label htmlFor={`${id}-frequence`}>{t('frequency')}</Label>
        <Input
          profil="entier"
          placeholder={t('frequencyPlaceholder')}
          id={`${id}-frequence`}
          min={RADAR_CRAWL_FREQUENCY_MIN}
          max={RADAR_CRAWL_FREQUENCY_MAX}
          value={valeurs.frequence}
          onChange={(event) => saisir('frequence', event.target.value)}
          aria-describedby={`${id}-frequence-aide`}
        />
        <p id={`${id}-frequence-aide`} className="text-detail text-muted-foreground">
          {t('frequencyHint', { min: RADAR_CRAWL_FREQUENCY_MIN, max: RADAR_CRAWL_FREQUENCY_MAX })}
        </p>
        {conflit('frequence', String(source.frequency_minutes))}
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${id}-pages`}>{t('maxPages')}</Label>
        <Input
          profil="entier"
          placeholder={t('maxPagesPlaceholder')}
          id={`${id}-pages`}
          min={1}
          max={RADAR_CRAWL_MAX_PAGES_LIMIT}
          value={valeurs.pages}
          onChange={(event) => saisir('pages', event.target.value)}
          aria-describedby={`${id}-pages-aide`}
        />
        <p id={`${id}-pages-aide`} className="text-detail text-muted-foreground">{t('maxPagesHint', { max: RADAR_CRAWL_MAX_PAGES_LIMIT })}</p>
        {conflit('pages', String(source.max_pages))}
      </div>
      <div className="max-lg:hidden" aria-hidden="true" />
      <div className="space-y-1 lg:col-span-2">
        <Label htmlFor={`${id}-urls`}>{t('startUrls')}</Label>
        <Textarea
          profil="liens"
          id={`${id}-urls`}
          rows={2}
          placeholder={source.default_start_url ?? undefined}
          value={valeurs.urls}
          onChange={(event) => saisir('urls', event.target.value)}
          aria-describedby={`${id}-urls-aide`}
          className="font-mono text-detail md:text-detail"
          data-testid={`radar-collecte-urls-${source.site}`}
        />
        <p id={`${id}-urls-aide`} className="text-detail text-muted-foreground">
          {t('startUrlsHint', {
            hosts: source.start_hosts.join(', '),
            max: RADAR_CRAWL_MAX_START_URLS,
            fallback: source.default_start_url ?? VALEUR_ABSENTE,
          })}
        </p>
        {conflit('urls', (source.start_urls ?? []).join(', '))}
      </div>
      <div className="flex items-end justify-end gap-2">
        {modifies.size > 0 ? null : <span className="pb-2 text-detail text-muted-foreground">{t('unchanged')}</span>}
        <Button type="submit" variant="outline" size="sm" disabled={occupe}>{t('save')}</Button>
      </div>
    </form>
  );
}

/**
 * TCK-3067 (audit 12, chantier E) — **un site collecté, en une ligne** : son nom et son état, au nom de qui il tourne,
 * sa portée, sa découverte, sa fréquence et ses pages, son dernier passage et son issue, ses annonces neuves sur 7
 * jours. Au `super_admin` (`platform.radar.publish`), la ligne se déplie sur ses réglages ; « Allumer » est le seul
 * bouton plein (site éteint) ; un site allumé porte un menu — « Lancer un passage maintenant » (en votre nom, sur le
 * budget d'IA) et « Éteindre le site ». **« Lancer un passage » n'est offert que sur un site allumé** (tranché à la
 * rédaction : l'API, elle, accepte encore un passage sur un site éteint).
 *
 * Une source ciblée qu'aucune cible active ne lit (`active_targets_reading = 0`) n'apportera aucune annonce neuve :
 * la ligne le dit, avec « Poser une cible » au `super_admin`.
 */
export function LigneDuSite({ source, idNoteOperateur }: { readonly source: RadarCrawlSource; readonly idNoteOperateur: string }) {
  const t = useTranslations('superAdmin.pages.radar.collecte.sites');
  const tCrawl = useTranslations('superAdmin.pages.radar.crawl');
  const tSites = useTranslations('superAdmin.pages.radar.sites');
  const fmt = useFormatteurs();
  const frequence = useFrequence();
  const arret = useLibelleDArret();
  const messageEchec = useMessageEchecCollecte();
  const queryClient = useQueryClient();
  const regle = usePeutAgir('platform.radar.publish');
  const [deplie, setDeplie] = useState(false);
  // TCK-3811 (P331.10) — dépliés une fois, les réglages restent montés : replier la ligne ne jette pas la saisie.
  const [reglagesMontes, setReglagesMontes] = useState(false);
  const [retour, setRetour] = useState<string | null>(null);
  const idReglages = `radar-collecte-reglages-${source.site}`;

  const relire = () => {
    void queryClient.invalidateQueries({ queryKey: radarKeys.crawlSources() });
  };
  const regler = useMutation<unknown, ApiError, RadarCrawlSourceChanges>({
    mutationFn: (changes) => patchRadarCrawlSource(source.site, changes),
    onSuccess: () => {
      setRetour(tCrawl('saved'));
      relire();
    },
    onError: () => setRetour(null),
  });
  const lancer = useMutation<unknown, ApiError, void>({
    mutationFn: () => startRadarCrawlRun(source.site),
    onSuccess: () => {
      setRetour(tCrawl('runQueued'));
      void queryClient.invalidateQueries({ queryKey: [...radarKeys.all, 'crawl'] });
    },
    onError: () => setRetour(null),
  });
  const erreur = regler.error ?? lancer.error;
  const occupe = regler.isPending || lancer.isPending;
  const nom = tSites(source.site);
  const portee: RadarCrawlScope = source.scope ?? 'targeted';
  const sansCible = portee === 'targeted' && source.active_targets_reading === 0;
  const dernier = source.last_run ?? null;
  const neuves = source.new_last_7_days;

  const details = [
    t('scope', { value: tCrawl(`scope.values.${portee}`).toLocaleLowerCase('fr') }),
    source.discovery ? tCrawl(`discovery.values.${source.discovery}`).toLocaleLowerCase('fr') : null,
    frequence(source.frequency_minutes),
    t('pages', { count: source.max_pages }),
  ].filter((m): m is string => m !== null);

  return (
    <li className="relative border-b border-border last:border-b-0" data-testid={`radar-collecte-source-${source.site}`}>
      <div className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2 text-ui md:flex-nowrap">
        {regle ? (
          <button
            type="button"
            aria-expanded={deplie}
            aria-controls={deplie ? idReglages : undefined}
            aria-label={t(deplie ? 'collapse' : 'expand', { site: nom })}
            onClick={() => {
              setDeplie((d) => !d);
              setReglagesMontes(true);
            }}
            className="-ml-1 inline-flex size-8 flex-none items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            data-testid={`radar-collecte-deplier-${source.site}`}
          >
            {deplie ? <ChevronDown className="size-4" aria-hidden="true" /> : <ChevronRight className="size-4" aria-hidden="true" />}
          </button>
        ) : null}
        <span className="w-[9.375rem] flex-none leading-tight">
          <span className="block font-semibold text-foreground">{nom}</span>
          <StatusBadge
            className="mt-1"
            tone={source.enabled ? 'success' : 'neutral'}
            label={source.enabled ? tCrawl('enabled') : tCrawl('disabled')}
          />
        </span>
        <span className="min-w-0 flex-1 basis-56 leading-tight">
          <span className="block truncate" data-testid={`radar-collecte-operateur-${source.site}`}>
            {!source.enabled
              ? t('nobody')
              : source.operator
                ? source.enabled_at
                  ? t('operatorSince', { name: source.operator.name, date: fmt.jourMois(source.enabled_at) })
                  : tCrawl('operator', { name: source.operator.name })
                : tCrawl('noOperator')}
          </span>
          <span className="block truncate text-detail text-muted-foreground" data-testid={`radar-collecte-details-${source.site}`}>
            {details.join(' · ')}
          </span>
        </span>
        <span className="w-[9.375rem] flex-none leading-tight" data-testid={`radar-collecte-dernier-${source.site}`}>
          <span className="block tabular-nums">{dernier?.started_at ? `${fmt.jourMois(dernier.started_at)} ${fmt.heure(dernier.started_at)}` : t('noRun')}</span>
          {dernier ? (
            <span className={cn('block truncate text-detail', TON_DU_PASSAGE[dernier.status] === 'danger' ? 'text-destructive' : 'text-muted-foreground')}>
              {/* L'issue du passage ; un échec dit son motif. */}
              {dernier.status === 'failed' && dernier.stop_reason ? arret(dernier.stop_reason) : tCrawl(`status.${dernier.status}`)}
            </span>
          ) : null}
        </span>
        <span className="w-20 flex-none text-right leading-tight" data-testid={`radar-collecte-neuves-${source.site}`}>
          <span className={cn('block font-semibold tabular-nums lg:text-ui', !neuves && 'text-muted-foreground')}>
            {neuves === undefined ? VALEUR_ABSENTE : fmt.nombre(neuves)}
          </span>
          <span className="block text-[0.6875rem] text-muted-foreground">{t('newLast7')}</span>
        </span>
        <Geste geste="platform.radar.publish">
          <span className="flex w-[7.25rem] flex-none items-center justify-end gap-1">
            {source.enabled ? (
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={(
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="ghost"
                      aria-label={t('menu', { site: nom })}
                      enAttente={occupe}
                      data-testid={`radar-collecte-menu-${source.site}`}
                    />
                  )}
                >
                  <MoreHorizontal className="size-4" aria-hidden="true" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-[18.75rem] p-1">
                  <DropdownMenuItem
                    onClick={() => lancer.mutate()}
                    className="flex-col items-start gap-0.5"
                    data-testid={`radar-collecte-lancer-${source.site}`}
                  >
                    <span className="flex items-center gap-2 text-ui font-medium">
                      <Play className="size-3.5" aria-hidden="true" />
                      {t('runNow')}
                    </span>
                    <span className="pl-5 text-detail text-muted-foreground">{t('runNowHint')}</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => regler.mutate({ enabled: false })}
                    className="gap-2 text-ui"
                    data-testid={`radar-collecte-bascule-${source.site}`}
                  >
                    <Pause className="size-3.5" aria-hidden="true" />
                    {t('disableSite')}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <Button
                type="button"
                size="sm"
                disabled={occupe}
                onClick={() => regler.mutate({ enabled: true })}
                aria-describedby={idNoteOperateur}
                data-testid={`radar-collecte-bascule-${source.site}`}
              >
                {tCrawl('enable')}
              </Button>
            )}
          </span>
        </Geste>
      </div>

      {source.enabled && !source.operator ? (
        <WarningBanner
          className="mx-4 mb-3"
          icon={<TriangleAlert className="size-4" aria-hidden="true" />}
          data-testid={`radar-collecte-sans-operateur-${source.site}`}
        >
          {tCrawl('enabledWithoutOperator')}
        </WarningBanner>
      ) : null}

      {sansCible ? (
        <div
          className="mx-4 mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-warning/30 bg-warning/[0.07] px-3 py-2 text-ui"
          data-testid={`radar-collecte-sans-cible-${source.site}`}
        >
          <TriangleAlert className="size-4 flex-none text-warning" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            {t.rich('noActiveTarget', { strong: (morceau) => <strong className="font-semibold">{morceau}</strong> })}
          </span>
          <Geste geste="platform.radar.publish">
            <Link
              href={CHEMIN_DES_CIBLES}
              className="rounded-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              data-testid={`radar-collecte-poser-cible-${source.site}`}
            >
              {t('postTarget')} ›
            </Link>
          </Geste>
        </div>
      ) : null}

      {regle && reglagesMontes ? (
        <div hidden={!deplie}>
          <ReglagesDuSite
            source={source}
            occupe={occupe}
            onRegler={(changes) => regler.mutate(changes)}
          />
        </div>
      ) : null}

      {erreur ? (
        <p role="alert" className="px-4 pb-3 text-sm text-destructive">{messageEchec(erreur)}</p>
      ) : retour ? (
        <p role="status" className="px-4 pb-3 text-sm text-muted-foreground">{retour}</p>
      ) : null}
    </li>
  );
}
