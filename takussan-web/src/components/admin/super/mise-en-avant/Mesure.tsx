'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';

import { EtatDeLecture } from '@/components/admin/super/briques';
import { fetchBoostStats, type BoostStatsResponse, type BoostStatsRow } from '@/components/boost/admin/api';
import { DataTable, type DataTableColumn } from '@/components/console/DataTable';
import { DatePicker } from '@/components/ui/date-picker';
import { PuceDeFiltre } from '@/components/ui/puce-de-filtre';
import { useMatchesMedia } from '@/hooks/useMatchesMedia';
import { useVueDansLUrl } from '@/hooks/useVueDansLUrl';
import { useFormatteurs, VALEUR_ABSENTE, type Formatteurs } from '@/lib/format/useFormatteurs';
import { decalerJour, estUnJourDeLApi, jourDeLApi } from '@/lib/jour-de-l-api';
import { REQUETE_SOUS_MD } from '@/lib/seuils-d-ecran';
import { cn } from '@/lib/utils';

import { CadreDeLaMiseEnAvant, Chiffre, CLASSES_DE_TABLE } from './pieces';

/** `passedValidation` de `BoostStatsRequest` : 92 jours au plus entre « du » et « au ». */
export const FENETRE_MAX_JOURS = 92;
const RACCOURCIS = [7, 30, 90] as const;
/** La table garde les douze derniers jours ; la courbe, toute la période. */
const JOURS_DE_LA_TABLE = 12;

/**
 * P230.05 (TCK-2236), repris par TCK-3048 — les bornes de « Du » et « Au » : `to` `after_or_equal:from` et
 * `before_or_equal:` demain (jour de l'API), fenêtre de 92 jours au plus.
 */
export function bornesDeLaFenetre(du: string, au: string, demain: string) {
  const auMax = du && decalerJour(du, FENETRE_MAX_JOURS) < demain ? decalerJour(du, FENETRE_MAX_JOURS) : demain;
  return {
    du: { min: au ? decalerJour(au, -FENETRE_MAX_JOURS) : undefined, max: au || undefined },
    au: { min: du || undefined, max: auMax },
  };
}

/** Un jour SANS impression, passé (ni aujourd'hui, qui court encore, ni demain). */
export function estUnJourAZero(ligne: BoostStatsRow, aujourdhui: string): boolean {
  return ligne.impressions === 0 && ligne.date < aujourdhui;
}

/**
 * TCK-3048 (audit 10, chantier F, AC5) — « Mesure » : la période en raccourcis (7, 30, 90 jours) ou par le sélecteur
 * de date maison (92 jours au plus, bornée à demain) ; chiffres Impressions · Clics · Taux de clic · Crédits dépensés
 * (annonces et annuaire) ; la courbe et la table par jour, où un jour sans impression reste une ligne à zéro,
 * SIGNALÉE (l'API rend une ligne par jour, zéros compris) ; les places d'annuaire (TCK-2525), même sans impression.
 */
export function Mesure() {
  const t = useTranslations('superAdmin.miseEnAvant.mesure');
  const fmt = useFormatteurs();
  const telephone = useMatchesMedia(REQUETE_SOUS_MD);
  const { params, remplacer } = useVueDansLUrl();
  const [aujourdhui] = useState(() => jourDeLApi());
  const demain = decalerJour(aujourdhui, 1);

  const duUrl = params.get('du');
  const auUrl = params.get('au');
  const personnalisee = duUrl !== null && auUrl !== null && estUnJourDeLApi(duUrl) && estUnJourDeLApi(auUrl) && duUrl <= auUrl;
  const raccourci = Number(params.get('jours') ?? '30');
  const jours = (RACCOURCIS as readonly number[]).includes(raccourci) ? raccourci : 30;
  const fenetre = personnalisee ? { from: duUrl, to: auUrl } : { from: decalerJour(aujourdhui, -(jours - 1)), to: aujourdhui };
  const bornes = bornesDeLaFenetre(fenetre.from, fenetre.to, demain);

  const stats = useQuery({ queryKey: ['super-admin', 'boost-stats', fenetre], queryFn: () => fetchBoostStats(fenetre) });
  const donnees = stats.data;

  const choisirJour = (cle: 'du' | 'au', valeur: string) => {
    const suite = { du: cle === 'du' ? valeur : fenetre.from, au: cle === 'au' ? valeur : fenetre.to };
    if (suite.du && suite.au && suite.du <= suite.au) remplacer({ du: suite.du, au: suite.au, jours: null });
  };

  return (
    <CadreDeLaMiseEnAvant>
      <div className="space-y-5" data-testid="mise-en-avant-mesure">
        <div className="flex flex-wrap items-center gap-2">
          {telephone ? (
            <p className="text-[0.8125rem] text-muted-foreground">{t('periode', { du: fmt.jourMois(fenetre.from), au: fmt.jourMois(fenetre.to) })}</p>
          ) : (
            <>
              {RACCOURCIS.map((n) => (
                <PuceDeFiltre key={n} taille="sm" active={!personnalisee && jours === n} onClick={() => remplacer({ jours: n === 30 ? null : n, du: null, au: null })} data-testid={`mesure-raccourci-${n}`}>
                  {t('raccourci', { count: n })}
                </PuceDeFiltre>
              ))}
              <span className="ml-2 text-[0.8125rem] text-muted-foreground">{t('du')}</span>
              <DatePicker aria-label={t('du')} id="mesure-du" value={fenetre.from} min={bornes.du.min} max={bornes.du.max} onValueChange={(v) => choisirJour('du', v)} className="w-[10rem]" />
              <span className="text-[0.8125rem] text-muted-foreground">{t('au')}</span>
              <DatePicker aria-label={t('au')} id="mesure-au" value={fenetre.to} min={bornes.au.min} max={bornes.au.max} onValueChange={(v) => choisirJour('au', v)} className="w-[10rem]" />
              <span className="ml-auto text-detail text-muted-foreground">{t('aide', { heure: fmt.heure(new Date()) })}</span>
            </>
          )}
        </div>

        <EtatDeLecture chargement={stats.isPending} erreur={stats.error} donnee={stats.data} onRetry={() => void stats.refetch()} quoi="lecture" lignesDeSquelette={4} classeDeLigne="h-20">
          {donnees ? <Lecture donnees={donnees} aujourdhui={aujourdhui} telephone={telephone} fmt={fmt} /> : null}
        </EtatDeLecture>
      </div>
    </CadreDeLaMiseEnAvant>
  );
}

function Lecture({ donnees, aujourdhui, telephone, fmt }: { readonly donnees: BoostStatsResponse; readonly aujourdhui: string; readonly telephone: boolean; readonly fmt: Formatteurs }) {
  const t = useTranslations('superAdmin.miseEnAvant.mesure');
  const pourcent = (x: number) => fmt.nombre(x, { style: 'percent', minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const { totals, spotlights } = donnees;
  const annonces = totals.credits_spent ?? 0;
  const annuaire = spotlights?.credits_spent ?? 0;
  const zeros = donnees.data.filter((l) => estUnJourAZero(l, aujourdhui));
  const tableau = [...donnees.data].reverse().slice(0, JOURS_DE_LA_TABLE);

  const colonnes: DataTableColumn<BoostStatsRow>[] = [
    {
      id: 'jour',
      header: t('colonnes.jour'),
      className: 'tabular-nums',
      cell: (r) => (
        <span className="flex items-center gap-2">
          {fmt.jourMois(r.date)}
          {r.date === aujourdhui ? <span className="text-muted-foreground">{t('enCours')}</span> : null}
          {estUnJourAZero(r, aujourdhui) ? (
            <span className="text-detail font-medium text-warning" data-testid={`mesure-zero-${r.date}`}>
              {t('sansImpression')}
            </span>
          ) : null}
        </span>
      ),
    },
    { id: 'impressions', header: t('colonnes.impressions'), align: 'end', className: 'w-[7.5rem] tabular-nums', cell: (r) => fmt.nombre(r.impressions) },
    { id: 'clics', header: t('colonnes.clics'), align: 'end', className: 'w-[5.625rem] tabular-nums', cell: (r) => fmt.nombre(r.clicks) },
    { id: 'taux', header: t('colonnes.taux'), align: 'end', className: 'w-[5.625rem] tabular-nums text-muted-foreground', cell: (r) => (r.impressions === 0 ? VALEUR_ABSENTE : pourcent(r.ctr)) },
  ];

  return (
    <div className="space-y-5">
      <div role="group" aria-label={t('chiffres.aria')} className="grid grid-cols-2 gap-2 md:gap-3 lg:grid-cols-4">
        <Chiffre libelle={t('chiffres.impressions')} valeur={fmt.nombre(totals.impressions)} detail={telephone ? null : t('chiffres.impressionsDetail')} testid="mesure-impressions" />
        <Chiffre libelle={t('chiffres.clics')} valeur={fmt.nombre(totals.clicks)} detail={telephone ? null : t('chiffres.clicsDetail')} testid="mesure-clics" />
        <Chiffre libelle={t('chiffres.taux')} valeur={pourcent(totals.ctr)} detail={telephone ? null : t('chiffres.tauxDetail')} testid="mesure-taux" />
        <Chiffre
          libelle={t('chiffres.credits')}
          valeur={fmt.nombre(annonces + annuaire)}
          detail={telephone ? null : t('chiffres.creditsDetail', { annonces: fmt.nombre(annonces), annuaire: fmt.nombre(annuaire) })}
          testid="mesure-credits"
        />
      </div>

      <section className="rounded-xl border border-border bg-card p-4 md:p-5" aria-labelledby="mesure-courbe">
        <h2 id="mesure-courbe" className="mb-4 text-[0.9375rem] font-semibold">
          {t('courbe')}
        </h2>
        <CourbeDesImpressions lignes={donnees.data} aujourdhui={aujourdhui} fmt={fmt} />
        {zeros.length > 0 ? (
          <p className="mt-2 text-detail font-medium text-warning" data-testid="mesure-jours-a-zero">
            {t('joursAZero', { count: zeros.length, jours: zeros.map((z) => fmt.jourMois(z.date)).join(', ') })}
          </p>
        ) : null}
      </section>

      {/* Dès `xl` seulement : à 1024 px, le panneau laissait 66 px à la colonne du jour (TCK-4080). */}
      <div className="flex flex-col gap-5 xl:flex-row">
        {telephone ? null : (
          <div className="min-w-0 flex-1 space-y-2">
            <DataTable
              caption={t('caption')}
              columns={colonnes}
              rows={tableau}
              rowKey={(r) => r.date}
              rowProps={(r) => ({ 'data-testid': `mesure-jour-${r.date}`, className: cn('h-[2.5rem] [&>td]:align-middle [&>td]:whitespace-nowrap', estUnJourAZero(r, aujourdhui) && 'bg-warning/[0.05]') })}
              density="compact"
              colonneLibre={8}
              className={CLASSES_DE_TABLE}
              data-testid="mesure-table"
            />
            <p className="text-detail text-muted-foreground">{t('note', { count: JOURS_DE_LA_TABLE })}</p>
          </div>
        )}
        {/* TCK-2525 — hors de l'état vide des emplacements : une période sans impression peut avoir vendu des places. */}
        {spotlights ? (
          <section className="self-start rounded-xl border border-border bg-card xl:w-[18.75rem] xl:flex-none" aria-labelledby="mesure-places" data-testid="mesure-places">
            <h2 id="mesure-places" className="border-b border-border px-4 py-3 text-[0.9375rem] font-semibold">
              {t('places.titre')}
            </h2>
            <dl className="divide-y divide-border text-[0.8125rem]">
              {(
                [
                  ['achetees', spotlights.purchased],
                  ['offertes', spotlights.offered],
                  ['creditsDepenses', spotlights.credits_spent],
                  ['creditsRendus', spotlights.credits_refunded],
                ] as const
              ).map(([cle, valeur]) => (
                <div key={cle} className="flex h-10 items-center px-4">
                  <dt className="flex-1 text-muted-foreground">{t(`places.${cle}`)}</dt>
                  <dd className="font-semibold tabular-nums">{fmt.nombre(valeur)}</dd>
                </div>
              ))}
            </dl>
          </section>
        ) : null}
      </div>
    </div>
  );
}

/** La courbe des impressions par jour, en barres SVG maison ; un jour à zéro se signale d'un trait d'alerte. */
function CourbeDesImpressions({ lignes, aujourdhui, fmt }: { readonly lignes: readonly BoostStatsRow[]; readonly aujourdhui: string; readonly fmt: Formatteurs }) {
  const t = useTranslations('superAdmin.miseEnAvant.mesure');
  const plafond = Math.max(1, ...lignes.map((l) => l.impressions));
  const max = Math.ceil(plafond / 100) * 100 || 100;
  const n = Math.max(1, lignes.length);
  const l = 1000 / n;
  const reperes = [0, max / 2, max];
  const etiquettes = lignes.length > 0 ? [0, Math.floor((n - 1) / 4), Math.floor((n - 1) / 2), Math.floor((3 * (n - 1)) / 4), n - 1] : [];
  return (
    <figure aria-label={t('courbeAria')}>
      <div className="relative flex h-[10rem]">
        <div className="relative w-11 flex-none">
          {reperes.map((p) => (
            <span key={p} className="absolute right-2 -translate-y-1/2 text-[0.6875rem] tabular-nums text-muted-foreground" style={{ top: `${100 - (p / max) * 100}%` }}>
              {fmt.nombre(p)}
            </span>
          ))}
        </div>
        <div className="relative min-w-0 flex-1">
          {reperes.map((p) => (
            <span key={p} className="absolute inset-x-0 h-px bg-border/70" style={{ top: `${100 - (p / max) * 100}%` }} aria-hidden="true" />
          ))}
          <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" className="absolute inset-0 size-full" aria-hidden="true">
            {lignes.map((j, i) =>
              estUnJourAZero(j, aujourdhui) ? (
                <rect key={j.date} x={i * l + l * 0.2} width={l * 0.6} y={985} height={15} className="fill-warning" />
              ) : (
                <rect
                  key={j.date}
                  x={i * l + l * 0.2}
                  width={l * 0.6}
                  y={1000 - (j.impressions / max) * 1000}
                  height={(j.impressions / max) * 1000}
                  className={j.date >= aujourdhui ? 'fill-primary/40' : 'fill-primary/75'}
                />
              ),
            )}
          </svg>
        </div>
      </div>
      <div className="mt-2 ml-11 flex justify-between text-[0.6875rem] text-muted-foreground">
        {etiquettes.map((i, k) => (
          <span key={`${i}-${k}`}>{fmt.jourMois(lignes[i].date)}</span>
        ))}
      </div>
    </figure>
  );
}
